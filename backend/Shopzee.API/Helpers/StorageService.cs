using System.Net.Http.Headers;

namespace Shopzee.API.Helpers;

public class StorageService
{
    private readonly IConfiguration _config;
    private readonly ILogger<StorageService> _logger;
    private readonly string _bucket;
    private readonly string _region;
    private readonly string _accessKey;
    private readonly string _secretKey;

    public StorageService(IConfiguration config, ILogger<StorageService> logger)
    {
        _config    = config;
        _logger    = logger;
        _bucket    = config["AWS:S3Bucket"]    ?? Environment.GetEnvironmentVariable("AWS_S3_BUCKET")    ?? "shopzee-product-images";
        _region    = config["AWS:Region"]      ?? Environment.GetEnvironmentVariable("AWS_REGION")       ?? "us-east-1";
        _accessKey = config["AWS:AccessKey"]   ?? Environment.GetEnvironmentVariable("AWS_ACCESS_KEY_ID") ?? "";
        _secretKey = config["AWS:SecretKey"]   ?? Environment.GetEnvironmentVariable("AWS_SECRET_ACCESS_KEY") ?? "";
    }

    public async Task<string> UploadBase64Async(string base64DataUrl, string fileName)
    {
        if (string.IsNullOrWhiteSpace(_accessKey) || string.IsNullOrWhiteSpace(_secretKey))
            return base64DataUrl;

        try
        {
            var commaIdx = base64DataUrl.IndexOf(',');
            if (commaIdx < 0) return base64DataUrl;

            var header    = base64DataUrl.Substring(5, commaIdx - 5);
            var mimeType  = header.Split(';')[0];
            var ext       = mimeType.Split('/').LastOrDefault() ?? "jpeg";
            var bytes     = Convert.FromBase64String(base64DataUrl.Substring(commaIdx + 1));
            var key       = $"{fileName}-{Guid.NewGuid():N}.{ext}";

            // Use pre-signed URL approach via AWS SDK or direct HTTP
            var url = await UploadToS3Async(bytes, key, mimeType);
            _logger.LogInformation("Image uploaded to S3: {Key}", key);
            return url;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to upload image to S3");
            return base64DataUrl;
        }
    }

    private async Task<string> UploadToS3Async(byte[] bytes, string key, string contentType)
    {
        // AWS Signature Version 4
        var now        = DateTime.UtcNow;
        var dateStamp  = now.ToString("yyyyMMdd");
        var amzDate    = now.ToString("yyyyMMddTHHmmssZ");
        var service    = "s3";
        var host       = $"{_bucket}.s3.{_region}.amazonaws.com";
        var endpoint   = $"https://{host}/{key}";

        // Headers to sign
        var contentHash = BitConverter.ToString(
            System.Security.Cryptography.SHA256.HashData(bytes)
        ).Replace("-", "").ToLower();

        var headers = new SortedDictionary<string, string>
        {
            ["host"]                 = host,
            ["x-amz-content-sha256"] = contentHash,
            ["x-amz-date"]           = amzDate
        };

        var signedHeaders = string.Join(";", headers.Keys);
        var canonicalHeaders = string.Join("\n", headers.Select(h => $"{h.Key}:{h.Value}")) + "\n";

        var canonicalRequest = string.Join("\n",
            "PUT", $"/{key}", "",
            canonicalHeaders, signedHeaders, contentHash);

        var credentialScope = $"{dateStamp}/{_region}/{service}/aws4_request";
        var stringToSign = string.Join("\n",
            "AWS4-HMAC-SHA256", amzDate, credentialScope,
            BitConverter.ToString(
                System.Security.Cryptography.SHA256.HashData(
                    System.Text.Encoding.UTF8.GetBytes(canonicalRequest)
                )
            ).Replace("-", "").ToLower()
        );

        // Signing key
        byte[] Sign(byte[] key2, string data) =>
            new System.Security.Cryptography.HMACSHA256(key2)
                .ComputeHash(System.Text.Encoding.UTF8.GetBytes(data));

        var signingKey = Sign(
            Sign(Sign(Sign(
                System.Text.Encoding.UTF8.GetBytes($"AWS4{_secretKey}"),
                dateStamp), _region), service), "aws4_request");

        var signature = BitConverter.ToString(
            new System.Security.Cryptography.HMACSHA256(signingKey)
                .ComputeHash(System.Text.Encoding.UTF8.GetBytes(stringToSign))
        ).Replace("-", "").ToLower();

        var authHeader = $"AWS4-HMAC-SHA256 Credential={_accessKey}/{credentialScope}, SignedHeaders={signedHeaders}, Signature={signature}";

        using var client  = new HttpClient();
        using var content = new ByteArrayContent(bytes);
        content.Headers.ContentType = new MediaTypeHeaderValue(contentType);

        var request = new HttpRequestMessage(HttpMethod.Put, endpoint) { Content = content };
        request.Headers.TryAddWithoutValidation("Authorization", authHeader);
        request.Headers.TryAddWithoutValidation("x-amz-date", amzDate);
        request.Headers.TryAddWithoutValidation("x-amz-content-sha256", contentHash);

        var response = await client.SendAsync(request);
        if (!response.IsSuccessStatusCode)
        {
            var err = await response.Content.ReadAsStringAsync();
            throw new Exception($"S3 upload failed: {response.StatusCode} — {err.Substring(0, Math.Min(200, err.Length))}");
        }

        return $"https://{host}/{key}";
    }

    public async Task<List<string>> ProcessImagesAsync(List<string> images, string productName)
    {
        var result = new List<string>();
        var slug   = productName.ToLower().Replace(" ", "-").Replace("'", "").Replace("/", "-");
        var i      = 0;

        foreach (var img in images)
        {
            if (img.StartsWith("data:"))
                result.Add(await UploadBase64Async(img, $"product-{slug}-{i++}"));
            else
                result.Add(img);
        }

        return result;
    }
}
