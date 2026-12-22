import {
  Component, inject, AfterViewInit, OnInit, ElementRef,
  PLATFORM_ID, OnDestroy, signal, computed
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink, Router } from '@angular/router';
import { ProductService } from '../../core/services/product.service';
import { ProductCacheService } from '../../core/services/product-cache.service';
import { CartService } from '../../core/services/cart.service';
import { WishlistService } from '../../core/services/wishlist.service';
import { ToastService } from '../../core/services/toast.service';
import { SvgIconsComponent } from '../../shared/components/svg-icons/svg-icons.component';
import { SafeUrlPipe } from '../../shared/pipes/safe-url.pipe';
import { SiteImagesService } from '../../core/services/site-images.service';
import { Product } from '../../core/models/product.model';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink, SvgIconsComponent, SafeUrlPipe],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent implements OnInit, AfterViewInit, OnDestroy {

  private productService  = inject(ProductService);
  private cache           = inject(ProductCacheService);
  private cartService     = inject(CartService);
  private wishlistService = inject(WishlistService);
  private toastService    = inject(ToastService);
  private router          = inject(Router);
  private el              = inject(ElementRef);
  private platformId      = inject(PLATFORM_ID);
  readonly siteImages     = inject(SiteImagesService);

  private _womenProducts = signal<Product[]>(this.cache.women());
  private _menProducts   = signal<Product[]>(this.cache.men());
  private _allProducts   = signal<Product[]>(this.cache.all());

  womenProducts         = this._womenProducts.asReadonly();
  menProducts           = this._menProducts.asReadonly();

  // New Arrivals marquee: isNew products — balanced men+women
  allProductsForMarquee = computed(() => {
    const all = this._allProducts();
    const newOnes = all.filter(p => p.isNew && p.images?.length > 0);
    const women = newOnes.filter(p => p.category?.toLowerCase() === 'women');
    const men   = newOnes.filter(p => p.category?.toLowerCase() === 'men');

    if (men.length === 0) return women;
    if (women.length === 0) return men;

    // Interleave: 1 women, 1 men
    const result: Product[] = [];
    const max = Math.max(women.length, men.length);
    for (let i = 0; i < max; i++) {
      if (i < women.length) result.push(women[i]);
      if (i < men.length)   result.push(men[i]);
    }
    return result;
  });

  loading = signal(false);

  private observers: IntersectionObserver[] = [];

  testimonials = [
    {
      name: 'Ayesha Malik', location: 'Lahore', rating: 5,
      text: 'Absolutely stunning quality! The embroidery on my suit was even more beautiful in person. Will definitely order again.'
    },
    {
      name: 'Fatima Khan', location: 'Karachi', rating: 5,
      text: 'STYLEMAKER never disappoints. Fast delivery, premium packaging, and the fabric quality is exceptional.'
    },
    {
      name: 'Sana Rehman', location: 'Islamabad', rating: 5,
      text: 'The cream shalwar kameez for my husband was perfect for Eid. He got so many compliments!'
    }
  ];

  ngOnInit() {
    // Load from cache — instant if prefetch already done
    const applyCache = () => {
      const all   = this.cache.all();
      const women = this.cache.women();
      const men   = this.cache.men();
      if (women.length) this._womenProducts.set(women);
      if (men.length)   this._menProducts.set(men);
      if (all.length)   this._allProducts.set(all);
      this.loading.set(false);
      // Reinit reveal after products render
      setTimeout(() => this.reinitReveal(), 200);
    };

    if (this.cache.loaded()) {
      applyCache();
    } else {
      this.loading.set(true);
      const check = setInterval(() => {
        if (this.cache.loaded()) { clearInterval(check); applyCache(); }
      }, 50);
    }
  }

  ngAfterViewInit() {
    if (!isPlatformBrowser(this.platformId)) return;
    this.initScrollReveal();
  }

  ngOnDestroy() {
    this.observers.forEach(o => o.disconnect());
  }

  private initScrollReveal() {
    // Disconnect old observers
    this.observers.forEach(o => o.disconnect());
    this.observers = [];

    const obs = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.02, rootMargin: '0px 0px 0px 0px' });

    this.el.nativeElement
      .querySelectorAll('.reveal, .reveal-left, .reveal-right')
      .forEach((el: Element) => {
        // If already in viewport, reveal immediately
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight && rect.bottom > 0) {
          el.classList.add('revealed');
        } else {
          obs.observe(el);
        }
      });

    this.observers.push(obs);
  }

  reinitReveal() {
    if (!isPlatformBrowser(this.platformId)) return;
    setTimeout(() => this.initScrollReveal(), 100);
  }
  addToCart(product: Product) {
    this.cartService.addItem(product, product.sizes[1] || product.sizes[0], product.colors[0]);
    this.toastService.cart(`${product.name} added to cart`);
    this.router.navigate(['/cart']);
  }

  toggleWishlist(product: Product) {
    this.wishlistService.toggle(product);
    const msg = this.wishlistService.isWishlisted(product.id)
      ? `${product.name} added to wishlist`
      : `${product.name} removed from wishlist`;
    this.toastService.wishlist(msg);
  }

  isWishlisted(id: number): boolean {
    return this.wishlistService.isWishlisted(id);
  }

  formatPrice(price: number): string {
    return 'PKR ' + price.toLocaleString('en-PK');
  }

  stars(rating: number): number[] {
    return Array(5).fill(0).map((_, i) => i < Math.floor(rating) ? 1 : 0);
  }
}
