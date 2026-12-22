using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Shopzee.API.Data;
using Shopzee.API.DTOs;
using Shopzee.API.Helpers;

namespace Shopzee.API.Controllers;

[ApiController]
[Route("api/admin")]
[Authorize(Roles = "admin")]
public class AdminController(ShopzeeDbContext db) : ControllerBase
{
    // GET api/admin/dashboard
    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard()
    {
        var now    = DateTime.UtcNow;
        var chart8 = now.AddMonths(-7);
        var chartStart = new DateTime(chart8.Year, chart8.Month, 1, 0, 0, 0, DateTimeKind.Utc);

        // Run all queries in parallel
        var t1  = db.Orders.Where(o => o.Status != "cancelled").SumAsync(o => (decimal?)o.Total);
        var t2  = db.Orders.CountAsync();
        var t3  = db.Users.CountAsync(u => u.Role == "customer");
        var t4  = db.Products.CountAsync(p => p.IsActive);
        var t5  = db.Orders.CountAsync(o => o.Status == "pending" || o.Status == "processing");
        var t6  = db.Products.CountAsync(p => p.IsActive && p.Stock <= 5);

        // Revenue chart — single query grouped by month
        var t7  = db.Orders
            .Where(o => o.CreatedAt >= chartStart && o.Status != "cancelled")
            .GroupBy(o => new { o.CreatedAt.Year, o.CreatedAt.Month })
            .Select(g => new { g.Key.Year, g.Key.Month, Revenue = g.Sum(x => x.Total), Count = g.Count() })
            .ToListAsync();

        // Recent orders — single query
        var t8  = db.Orders
            .Include(o => o.User)
            .OrderByDescending(o => o.CreatedAt)
            .Take(5)
            .Select(o => new RecentOrderDto
            {
                Id            = o.Id,
                OrderNumber   = o.OrderNumber,
                CustomerName  = o.User.Name,
                CustomerEmail = o.User.Email,
                Total         = o.Total,
                Status        = o.Status,
                CreatedAt     = o.CreatedAt
            }).ToListAsync();

        // Top products — single query
        var t9  = db.OrderItems
            .GroupBy(oi => new { oi.ProductId, oi.ProductName, oi.ProductImage })
            .Select(g => new TopProductDto
            {
                ProductId    = g.Key.ProductId,
                ProductName  = g.Key.ProductName,
                ProductImage = g.Key.ProductImage,
                TotalSold    = g.Sum(x => x.Quantity),
                TotalRevenue = g.Sum(x => x.UnitPrice * x.Quantity)
            })
            .OrderByDescending(x => x.TotalSold)
            .Take(5)
            .ToListAsync();

        await Task.WhenAll(t1, t2, t3, t4, t5, t6, t7, t8, t9);

        var totalRevenue   = t1.Result ?? 0;
        var totalOrders    = t2.Result;
        var avgOrderValue  = totalOrders > 0 ? totalRevenue / totalOrders : 0;

        // Build chart from grouped result
        var monthlyMap = t7.Result.ToDictionary(x => (x.Year, x.Month), x => (x.Revenue, x.Count));
        var chartData  = new List<RevenueChartDto>();
        for (int i = 7; i >= 0; i--)
        {
            var month = now.AddMonths(-i);
            monthlyMap.TryGetValue((month.Year, month.Month), out var data);
            chartData.Add(new RevenueChartDto
            {
                Label      = month.ToString("MMM"),
                Value      = data.Revenue,
                OrderCount = data.Count
            });
        }

        return Ok(new DashboardStatsDto
        {
            TotalRevenue     = totalRevenue,
            TotalOrders      = totalOrders,
            TotalCustomers   = t3.Result,
            TotalProducts    = t4.Result,
            AvgOrderValue    = avgOrderValue,
            PendingOrders    = t5.Result,
            LowStockProducts = t6.Result,
            RevenueChart     = chartData,
            RecentOrders     = t8.Result,
            TopProducts      = t9.Result
        });
    }

    // GET api/admin/customers
    [HttpGet("customers")]
    public async Task<IActionResult> GetCustomers(
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20)
    {
        var q = db.Users.Where(u => u.Role == "customer").AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.ToLower();
            q = q.Where(u => u.Name.ToLower().Contains(s) || u.Email.ToLower().Contains(s));
        }

        var total = await q.CountAsync();
        var users = await q
            .OrderByDescending(u => u.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        var result = new List<CustomerAdminDto>();
        foreach (var u in users)
        {
            var orders = await db.Orders.Where(o => o.UserId == u.Id).ToListAsync();
            result.Add(new CustomerAdminDto
            {
                Id          = u.Id,
                Name        = u.Name,
                Email       = u.Email,
                Phone       = u.Phone,
                TotalOrders = orders.Count,
                TotalSpent  = orders.Where(o => o.Status != "cancelled").Sum(o => o.Total),
                JoinedAt    = u.CreatedAt,
                IsActive    = u.IsActive
            });
        }

        return Ok(new { items = result, totalCount = total, page, pageSize });
    }

    // PUT api/admin/customers/{id}/toggle
    [HttpPut("customers/{id:int}/toggle")]
    public async Task<IActionResult> ToggleCustomer(int id)
    {
        var user = await db.Users.FindAsync(id);
        if (user is null || user.Role == "admin") return NotFound();
        user.IsActive = !user.IsActive;
        await db.SaveChangesAsync();
        return Ok(new { user.Id, user.IsActive });
    }

    // GET api/admin/analytics
    [HttpGet("analytics")]
    public async Task<IActionResult> Analytics([FromQuery] string range = "30d")
    {
        var days = range switch { "7d" => 7, "90d" => 90, "1y" => 365, _ => 30 };
        var since = DateTime.UtcNow.AddDays(-days);

        var revenue = await db.Orders
            .Where(o => o.CreatedAt >= since && o.Status != "cancelled")
            .SumAsync(o => (decimal?)o.Total) ?? 0;

        var orderCount = await db.Orders
            .CountAsync(o => o.CreatedAt >= since);

        var newCustomers = await db.Users
            .CountAsync(u => u.Role == "customer" && u.CreatedAt >= since);

        // Category breakdown
        var catBreakdown = await db.OrderItems
            .Include(oi => oi.Product).ThenInclude(p => p.Category)
            .Where(oi => oi.Order.CreatedAt >= since)
            .GroupBy(oi => oi.Product.Category.Name)
            .Select(g => new
            {
                category = g.Key,
                revenue  = g.Sum(x => x.UnitPrice * x.Quantity),
                units    = g.Sum(x => x.Quantity)
            })
            .ToListAsync();

        return Ok(new
        {
            revenue, orderCount, newCustomers,
            avgOrder     = orderCount > 0 ? revenue / orderCount : 0,
            categoryBreakdown = catBreakdown
        });
    }
}
