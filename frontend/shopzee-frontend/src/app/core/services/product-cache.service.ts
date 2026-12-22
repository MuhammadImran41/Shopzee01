import { Injectable, inject, signal, computed, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ProductApiService } from './api/product-api.service';
import { ProductService, apiToProduct } from './product.service';
import { Product } from '../models/product.model';

const LS_KEY     = 'STYLEMAKER_products_cache';
const LS_TTL_KEY = 'STYLEMAKER_products_cache_ts';
const CACHE_TTL  = 5 * 60 * 1000; // 5 minutes

@Injectable({ providedIn: 'root' })
export class ProductCacheService {
  private productApi     = inject(ProductApiService);
  private productService = inject(ProductService);
  private platformId     = inject(PLATFORM_ID);

  private _all      = signal<Product[]>([]);
  private _loaded   = signal(false);
  private _loading  = signal(false);

  readonly all      = this._all.asReadonly();
  readonly loaded   = this._loaded.asReadonly();
  readonly loading  = this._loading.asReadonly();

  readonly women    = computed(() => this._all().filter(p => p.category === 'women'));
  readonly men      = computed(() => this._all().filter(p => p.category === 'men'));
  readonly featured = computed(() => this._all().filter(p => p.isFeatured));
  readonly isNew    = computed(() => this._all().filter(p => p.isNew));
  readonly onSale   = computed(() => this._all().filter(p => p.discount && p.discount > 0));

  prefetch(): void {
    if (this._loaded() || this._loading()) return;

    // Try localStorage first — instant load
    if (isPlatformBrowser(this.platformId)) {
      try {
        const ts   = Number(localStorage.getItem(LS_TTL_KEY) || '0');
        const data = localStorage.getItem(LS_KEY);
        if (data && Date.now() - ts < CACHE_TTL) {
          const cached: Product[] = JSON.parse(data);
          if (cached.length) {
            this._all.set(cached);
            this._loaded.set(true);
            console.log(`[Cache] Loaded ${cached.length} products from localStorage`);
            // Still refresh in background silently
            this._fetchFromApi(true);
            return;
          }
        }
      } catch {}
    }

    // No cache — fetch from API
    this._loading.set(true);
    this._fetchFromApi(false);
  }

  private _fetchFromApi(silent: boolean): void {
    if (!silent) this._loading.set(true);

    this.productApi.getAll({ pageSize: 50 }).subscribe({
      next: res => {
        const products = res.items.map(apiToProduct);
        if (products.length) {
          this._all.set(products);
          // Save to localStorage
          if (isPlatformBrowser(this.platformId)) {
            try {
              localStorage.setItem(LS_KEY, JSON.stringify(products));
              localStorage.setItem(LS_TTL_KEY, String(Date.now()));
            } catch {}
          }
        }
        this._loaded.set(true);
        this._loading.set(false);
        console.log(`[Cache] Loaded ${products.length} products from API`);
      },
      error: () => {
        // If no cached data — keep empty array (no fake data)
        if (!this._all().length) {
          this._all.set([]);
        }
        this._loaded.set(true);
        this._loading.set(false);
        console.warn('[Cache] API unavailable');
      }
    });
  }

  refresh(): void {
    if (isPlatformBrowser(this.platformId)) {
      try {
        localStorage.removeItem(LS_KEY);
        localStorage.removeItem(LS_TTL_KEY);
      } catch {}
    }
    this._loaded.set(false);
    this._loading.set(false);
    this.prefetch();
  }

  getById(id: number): Product | undefined {
    return this._all().find(p => p.id === id);
  }

  filter(opts: { category?: string; isNew?: boolean; onSale?: boolean; search?: string }): Product[] {
    return this._all().filter(p => {
      if (opts.category && opts.category !== 'all' && p.category !== opts.category) return false;
      if (opts.isNew && !p.isNew) return false;
      if (opts.onSale && !(p.discount && p.discount > 0)) return false;
      if (opts.search) {
        const q = opts.search.toLowerCase();
        if (!p.name.toLowerCase().includes(q) &&
            !p.subCategory?.toLowerCase().includes(q) &&
            !p.tags?.some(t => t.toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }
}
