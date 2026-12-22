import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductApiService, ApiProduct } from '../../../../core/services/api/product-api.service';
import { ProductCacheService } from '../../../../core/services/product-cache.service';
import { apiToProduct } from '../../../../core/services/product.service';
import { SvgIconsComponent } from '../../../../shared/components/svg-icons/svg-icons.component';
import { SafeUrlPipe } from '../../../../shared/pipes/safe-url.pipe';
import { ToastService } from '../../../../core/services/toast.service';
import { trigger, transition, style, animate } from '@angular/animations';

@Component({
  selector: 'app-admin-products',
  standalone: true,
  imports: [CommonModule, FormsModule, SvgIconsComponent, SafeUrlPipe],
  animations: [
    trigger('modalAnim', [
      transition(':enter', [
        style({ opacity: 0, transform: 'translateY(16px)' }),
        animate('280ms ease', style({ opacity: 1, transform: 'translateY(0)' }))
      ]),
      transition(':leave', [
        animate('200ms ease', style({ opacity: 0, transform: 'translateY(16px)' }))
      ])
    ])
  ],
  template: `
    <div class="admin-section">
      <!-- Header -->
      <div class="section-top">
        <h1 class="admin-page-title">Products</h1>
        <div class="section-actions">
          <div class="search-box">
            <app-icon name="search" [size]="16" class="search-ico"/>
            <input
              type="search"
              [(ngModel)]="searchTerm"
              (ngModelChange)="onSearch()"
              placeholder="Search products..."
              class="admin-search-input"
              aria-label="Search products"
            />
          </div>
          <button class="btn btn-primary" (click)="openAddModal()">
            <app-icon name="plus" [size]="16"/> Add Product
          </button>
        </div>
      </div>

      <!-- Bulk Action Bar (shows when items selected) -->
      @if (selectedIds().size > 0) {
        <div class="bulk-bar">
          <span class="bulk-count">{{ selectedIds().size }} product{{ selectedIds().size > 1 ? 's' : '' }} selected</span>
          <div class="bulk-actions">
            <button class="btn btn-ghost btn-sm" (click)="clearSelection()">Deselect All</button>
            <button class="btn btn-dark btn-sm" (click)="bulkDeleteConfirm()">
              <app-icon name="trash" [size]="14"/> Delete Selected
            </button>
          </div>
        </div>
      }

      <!-- Loading -->
      @if (loading()) {
        <div class="loading-row">
          <div class="spinner"></div><span>Loading products...</span>
        </div>
      }

      <!-- Products Table -->
      @if (!loading()) {
        <div class="table-card">
          <div class="table-wrap">
            <table class="admin-table products-table">
              <thead>
                <tr>
                  <th class="th-check">
                    <input
                      type="checkbox"
                      class="row-check"
                      [checked]="isAllSelected()"
                      [indeterminate]="isIndeterminate()"
                      (change)="toggleSelectAll($event)"
                      aria-label="Select all"
                    />
                  </th>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (product of products(); track product.id) {
                  <tr [class.row-selected]="selectedIds().has(product.id)">
                    <td class="td-check">
                      <input
                        type="checkbox"
                        class="row-check"
                        [checked]="selectedIds().has(product.id)"
                        (change)="toggleSelect(product.id)"
                        [attr.aria-label]="'Select ' + product.name"
                      />
                    </td>
                    <td>
                      <div class="product-cell">
                        <img
                          [src]="product.images[0] || 'assets/images/women/women-1.png' | safeUrl"
                          [alt]="product.name"
                          class="product-thumb"
                          loading="lazy"
                        />
                        <div>
                          <span class="product-name">{{ product.name }}</span>
                          <span class="product-sku">{{ product.sku }}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span class="cat-badge cat-{{ product.categoryName.toLowerCase() }}">
                        {{ product.categoryName }}
                      </span>
                    </td>
                    <td>PKR {{ product.price | number }}</td>
                    <td>
                      <span [class]="getStockClass(product.stock)">{{ product.stock }}</span>
                    </td>
                    <td>
                      <span class="status-dot" [class]="product.isActive ? 'status-active' : 'status-inactive'">
                        {{ product.isActive ? 'Active' : 'Inactive' }}
                      </span>
                    </td>
                    <td>
                      <div class="action-btns">
                        <button class="icon-btn" (click)="editProduct(product)" aria-label="Edit">
                          <app-icon name="edit" [size]="16"/>
                        </button>
                        <button
                          class="icon-btn stock-toggle-btn"
                          [class.stock-toggle-btn--out]="!product.isInStock"
                          (click)="toggleStock(product)"
                          [attr.aria-label]="product.isInStock ? 'Mark out of stock' : 'Mark in stock'"
                          [title]="product.isInStock ? 'Mark Out of Stock' : 'Mark In Stock'"
                        >
                          <app-icon [name]="product.isInStock ? 'check' : 'close'" [size]="14"/>
                          <span class="stock-btn-label">{{ product.isInStock ? 'In Stock' : 'Out of Stock' }}</span>
                        </button>
                        <button class="icon-btn icon-btn--danger" (click)="deleteProduct(product.id)" aria-label="Delete">
                          <app-icon name="trash" [size]="16"/>
                        </button>
                      </div>
                    </td>
                  </tr>
                }
                @if (products().length === 0) {
                  <tr><td colspan="7" class="empty-row">No products found.</td></tr>
                }
              </tbody>
            </table>
          </div>
          <div class="table-footer">
            <span class="total-count">{{ totalCount() }} products total</span>
          </div>
        </div>
      }
    </div>

    <!-- Add / Edit Modal -->
    @if (modalOpen()) {
      <div class="overlay" (click)="modalOpen.set(false)"></div>
      <div class="admin-modal" [@modalAnim] role="dialog" aria-modal="true"
        [attr.aria-label]="editMode() ? 'Edit product' : 'Add product'">
        <div class="modal-header">
          <h2>{{ editMode() ? 'Edit Product' : 'Add New Product' }}</h2>
          <button (click)="modalOpen.set(false)" aria-label="Close">
            <app-icon name="close" [size]="20"/>
          </button>
        </div>
        <div class="modal-body">
          <div class="modal-two-col">

            <!-- LEFT: Image Upload -->
            <div class="modal-left">
              <div class="form-group">
                <label>Product Images</label>
                <div
                  class="img-upload-zone"
                  [class.drag-over]="imgDragOver"
                  (dragover)="onImgDragOver($event)"
                  (dragleave)="imgDragOver = false"
                  (drop)="onImgDrop($event)"
                >
                  @if (formProduct.images?.length) {
                    <div class="img-preview-list">
                      @for (img of formProduct.images; track $index) {
                        <div class="img-preview-item">
                          <img [src]="img" alt="Product image" class="img-preview-thumb"/>
                          <button class="img-remove-btn" (click)="removeImage($index)" aria-label="Remove image" type="button">
                            <app-icon name="close" [size]="10"/>
                          </button>
                        </div>
                      }
                      <label class="img-add-more" for="modal-img-upload" title="Add more images">
                        <app-icon name="plus" [size]="20"/>
                      </label>
                    </div>
                  } @else {
                    <label for="modal-img-upload" class="img-upload-label">
                      <app-icon name="upload" [size]="28" class="upload-icon"/>
                      <p class="upload-text">Drag & drop or click to upload</p>
                      <p class="upload-sub">PNG, JPG up to 10MB each</p>
                      <p class="upload-multi-hint">Ctrl+Click ya Shift+Click se multiple files select karo</p>
                    </label>
                  }
                  <input type="file" multiple accept="image/*" class="upload-input"
                    (change)="onImgFileSelect($event)" id="modal-img-upload" aria-label="Upload product images"/>
                </div>
              </div>

              <!-- Description -->
              <div class="form-group">
                <label>Description</label>
                <textarea [(ngModel)]="formProduct.description" rows="5" placeholder="Product description..."></textarea>
              </div>

              <!-- Colors removed from here - now in right panel -->
            </div>

            <!-- RIGHT: Fields -->
            <div class="modal-right">

              <!-- Name -->
              <div class="form-group span-2">
                <label>Product Name</label>
                <input [(ngModel)]="formProduct.name" type="text" placeholder="Enter product name"
                  (ngModelChange)="onNameChange($event)"/>
              </div>

              <!-- Category -->
              <div class="form-group">
                <label>Category</label>
                <select [(ngModel)]="formProduct.categoryId" class="form-select"
                  (ngModelChange)="onCategoryChange($event)">
                  <option [value]="1">Women</option>
                  <option [value]="2">Men</option>
                </select>
              </div>

              <!-- SKU -->
              <div class="form-group">
                <label>SKU <span class="sku-auto-label">(auto-generated)</span></label>
                <div class="sku-field">
                  <input [(ngModel)]="formProduct.sku" type="text" placeholder="e.g. WF-001"/>
                  <button class="sku-regen-btn" type="button" (click)="regenSku()" title="Re-generate SKU">↻</button>
                </div>
              </div>

              <!-- Price -->
              <div class="form-group">
                <label>Price (PKR)</label>
                <input [(ngModel)]="formProduct.price" type="number" placeholder="0"/>
              </div>

              <!-- Original Price -->
              <div class="form-group">
                <label>Original Price (PKR)</label>
                <input [(ngModel)]="formProduct.originalPrice" type="number" placeholder="0"/>
              </div>

              <!-- Discount % -->
              <div class="form-group">
                <label>Discount %</label>
                <input [(ngModel)]="formProduct.discountPercent" type="number" placeholder="0" min="0" max="100"/>
              </div>

              <!-- Stock -->
              <div class="form-group">
                <label>Stock</label>
                <input [(ngModel)]="formProduct.stock" type="number" placeholder="0"/>
              </div>

              <!-- Sub Category -->
              <div class="form-group">
                <label>Sub Category</label>
                <input [(ngModel)]="formProduct.subCategory" type="text" placeholder="e.g. Formal, Casual"/>
              </div>

              <!-- Stitch Type -->
              <div class="form-group">
                <label>Stitch Type</label>
                <select [(ngModel)]="formProduct.stitchType" class="form-select" (ngModelChange)="onStitchChange($event)">
                  <option value="">-- Select --</option>
                  <option value="stitched">Stitched</option>
                  <option value="unstitched">Unstitched</option>
                  <option value="semi-stitched">Semi Stitched</option>
                  <option value="readymade">Ready Made</option>
                </select>
              </div>

              <!-- Sizes — only for stitched/readymade -->
              @if (formProduct.stitchType !== 'unstitched') {
                <div class="form-group span-2">
                  <label>Sizes</label>
                  <div class="sizes-row">
                    @for (s of availableSizes; track s) {
                      <label class="size-chip" [class.selected]="isSizeSelected(s)">
                        <input type="checkbox" [checked]="isSizeSelected(s)" (change)="toggleSize(s)" style="display:none"/>
                        {{ s }}
                      </label>
                    }
                  </div>
                  <input [(ngModel)]="formProduct.sizesStr" type="text" placeholder="ya custom likhо: XS,S,M,L,XL" style="margin-top:0.5rem"/>
                </div>
              }

              <!-- Color Text Input -->
              <div class="form-group span-2">
                <label>Colors</label>
                <div class="color-text-wrap">
                  <input type="color" [(ngModel)]="newColor" class="color-picker-input" aria-label="Pick color"/>
                  <input type="text" [(ngModel)]="newColorText" placeholder="e.g. Red, Navy Blue, #FF0000" class="color-text-input"
                    (keydown.enter)="addColorFromText()"/>
                  <button class="btn btn-outline btn-sm" type="button" (click)="addColorFromText()">+ Add</button>
                </div>
                @if (formProduct.colorsArr?.length) {
                  <div class="colors-row" style="margin-top:0.5rem">
                    @for (color of formProduct.colorsArr; track $index) {
                      <div class="color-chip">
                        <span class="color-swatch" [style.background]="color"></span>
                        <span class="color-hex">{{ color }}</span>
                        <button class="color-remove" (click)="removeColor($index)" type="button">×</button>
                      </div>
                    }
                  </div>
                }
              </div>

              <!-- Checkboxes -->
              <div class="form-group span-2">
                <div class="checks-row">
                  <label class="check-label">
                    <input type="checkbox" [(ngModel)]="formProduct.isNew"/>
                    <span>Mark as New</span>
                  </label>
                  <label class="check-label">
                    <input type="checkbox" [(ngModel)]="formProduct.isFeatured"/>
                    <span>Featured Product</span>
                  </label>
                  <label class="check-label">
                    <input type="checkbox" [(ngModel)]="formProduct.isOnSale"/>
                    <span>On Sale</span>
                  </label>
                </div>
              </div>

            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" (click)="modalOpen.set(false)">Cancel</button>
          <button class="btn btn-primary" [disabled]="saving()" (click)="saveProduct()">
            {{ saving() ? 'Saving...' : (editMode() ? 'Save Changes' : 'Add Product') }}
          </button>
        </div>
      </div>
    }

    <!-- Delete Confirm Modal -->
    @if (deleteId() !== null) {
      <div class="overlay" (click)="deleteId.set(null)"></div>
      <div class="admin-modal admin-modal--sm" [@modalAnim] role="alertdialog"
        aria-modal="true" aria-label="Confirm delete">
        <div class="modal-header">
          <h2>Delete Product?</h2>
        </div>
        <div class="modal-body">
          <p>This action cannot be undone. The product will be deactivated.</p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" (click)="deleteId.set(null)">Cancel</button>
          <button class="btn btn-dark" (click)="confirmDelete()">Delete</button>
        </div>
      </div>
    }
    <!-- Bulk Delete Confirm Modal -->
    @if (bulkDeleteOpen()) {
      <div class="overlay" (click)="bulkDeleteOpen.set(false)"></div>
      <div class="admin-modal admin-modal--sm" [@modalAnim] role="alertdialog"
        aria-modal="true" aria-label="Confirm bulk delete">
        <div class="modal-header">
          <h2>Delete {{ selectedIds().size }} Products?</h2>
        </div>
        <div class="modal-body">
          <p>This will deactivate all {{ selectedIds().size }} selected products. This action cannot be undone.</p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" (click)="bulkDeleteOpen.set(false)">Cancel</button>
          <button class="btn btn-dark" [disabled]="bulkDeleting()" (click)="confirmBulkDelete()">
            {{ bulkDeleting() ? 'Deleting...' : 'Delete All' }}
          </button>
        </div>
      </div>
    }
  `,
  styles: [`
    .admin-section {}
    .section-top { display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; flex-wrap:wrap; gap:1rem; }
    .admin-page-title { font-family:var(--font-heading); font-size:var(--text-4xl); font-weight:400; }
    .section-actions { display:flex; gap:0.75rem; align-items:center; flex-wrap:wrap; }
    .search-box { display:flex; align-items:center; gap:0.5rem; border:1px solid var(--gray-200); background:var(--cream-light); padding:0.5rem 0.875rem; .search-ico{color:var(--gray-400);} }
    .admin-search-input { border:none; background:none; font-size:0.875rem; color:var(--black); outline:none; width:200px; &::placeholder{color:var(--gray-400);} }

    /* Image upload zone inside modal */
    .img-upload-zone {
      border: 2px dashed var(--gray-300); padding: 1.25rem; text-align: center;
      transition: all 0.3s; background: var(--cream); min-height: 200px;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.4rem;
      &.drag-over { border-color: var(--gold); background: rgba(201,168,76,0.05); }
    }
    .upload-icon { color: var(--gold); }
    .upload-text { font-size: 0.875rem; font-weight: 500; margin: 0; }
    .upload-sub { font-size: 0.775rem; color: var(--gray-400); margin: 0 0 0.25rem; }
    .upload-multi-hint { font-size: 0.72rem; color: var(--gold-dark); font-weight: 600; margin: 0.25rem 0 0; letter-spacing: 0.02em; }
    .upload-input { display: none; }
    .img-upload-label { display: flex; flex-direction: column; align-items: center; gap: 0.35rem; cursor: pointer; width: 100%; }

    /* Image previews */
    .img-preview-list { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: flex-start; width: 100%; padding: 0.25rem 0; }
    .img-preview-item { position: relative; width: 72px; height: 88px; flex-shrink: 0; }
    .img-preview-thumb { width: 72px; height: 88px; object-fit: cover; border: 2px solid var(--gold); display: block; }
    .img-remove-btn {
      position: absolute; top: -6px; right: -6px; width: 18px; height: 18px;
      background: var(--black); color: #fff; border: none; border-radius: 50%;
      display: flex; align-items: center; justify-content: center; cursor: pointer;
      padding: 0; line-height: 1;
    }
    .img-add-more {
      width: 72px; height: 88px; border: 2px dashed var(--gray-300); display: flex;
      align-items: center; justify-content: center; cursor: pointer; color: var(--gray-400);
      flex-shrink: 0; transition: all 0.2s;
      &:hover { border-color: var(--gold); color: var(--gold); }
    }

    /* SKU field */
    .sku-auto-label { font-size: 0.7rem; color: var(--gray-400); font-weight: 400; margin-left: 0.25rem; }
    .sku-field { display: flex; gap: 0.4rem; align-items: stretch; }
    .sku-field input { flex: 1; }
    .sku-regen-btn {
      padding: 0 0.75rem; border: 1px solid var(--gray-300); background: var(--cream);
      cursor: pointer; font-size: 1.1rem; color: var(--gray-500); transition: all 0.2s;
      &:hover { border-color: var(--gold); color: var(--gold); }
    }

    /* Colors */
    .colors-row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .color-chip {
      display: flex; align-items: center; gap: 0.3rem; border: 1px solid var(--gray-200);
      padding: 0.2rem 0.5rem; background: var(--cream); font-size: 0.75rem;
    }
    .color-swatch { width: 16px; height: 16px; border-radius: 50%; border: 1px solid rgba(0,0,0,0.1); flex-shrink: 0; }
    .color-hex { font-size: 0.7rem; color: var(--gray-500); }
    .color-remove { background: none; border: none; cursor: pointer; color: var(--gray-400); font-size: 1rem; line-height: 1; padding: 0 0.1rem; &:hover { color: var(--black); } }
    .color-add-wrap { display: flex; align-items: center; gap: 0.4rem; }
    .color-picker-input { width: 32px; height: 32px; border: 1px solid var(--gray-300); padding: 2px; cursor: pointer; background: none; }
    .color-text-wrap { display: flex; align-items: center; gap: 0.4rem; }
    .color-text-input { flex: 1; padding: 0.5rem 0.75rem; border: 1px solid var(--gray-300); background: var(--cream); font-size: 0.875rem; outline: none; &:focus{border-color:var(--gold);} }
    .btn-sm { padding: 0.3rem 0.625rem; font-size: 0.75rem; }
    .sizes-row { display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.25rem; }
    .size-chip { padding:0.3rem 0.75rem; border:1px solid var(--gray-300); cursor:pointer; font-size:0.8rem; transition:all 0.2s; user-select:none; &.selected{background:var(--black);color:#fff;border-color:var(--black);} &:hover{border-color:var(--gold);} }
    .checks-row { display:flex; flex-wrap:wrap; gap:1rem; align-items:center; padding:0.5rem 0; }
    .check-label { display:flex; align-items:center; gap:0.5rem; cursor:pointer; font-size:0.875rem; font-weight:500; white-space:nowrap;
      input[type=checkbox] { width:16px; height:16px; cursor:pointer; accent-color:var(--black); }
    }

    /* Bulk action bar */
    .bulk-bar {
      display: flex; align-items: center; justify-content: space-between;
      background: #1a1a1a; color: #fff; padding: 0.625rem 1rem;
      margin-bottom: 0.75rem; gap: 1rem; flex-wrap: wrap;
    }
    .bulk-count { font-size: 0.875rem; font-weight: 500; }
    .bulk-actions { display: flex; gap: 0.5rem; }

    /* Checkbox column */
    .th-check, .td-check { width: 40px; padding: 0.5rem 0.75rem; text-align: center; }
    .row-check { width: 16px; height: 16px; cursor: pointer; accent-color: var(--gold); }
    .row-selected { background: rgba(201,168,76,0.07); }

    /* Table */
    .loading-row { display:flex; align-items:center; gap:1rem; padding:2rem; color:var(--gray-400); }
    .spinner { width:24px; height:24px; border:2px solid var(--gray-200); border-top-color:var(--gold); border-radius:50%; animation:spin 0.7s linear infinite; }
    @keyframes spin { to{transform:rotate(360deg);} }
    .table-card { background:var(--cream-light); border:1px solid var(--gray-200); overflow:hidden; }
    .table-wrap { overflow-x:auto; }
    .products-table { width:100%; }
    .product-cell { display:flex; align-items:center; gap:0.75rem; }
    .product-thumb { width:48px; height:60px; object-fit:cover; object-position:top center; flex-shrink:0; }
    .product-name { display:block; font-size:0.875rem; font-weight:500; }
    .product-sku { display:block; font-size:0.7rem; color:var(--gray-400); letter-spacing:0.08em; }
    .cat-badge { padding:0.2rem 0.625rem; font-size:0.7rem; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; &.cat-women{background:rgba(233,30,99,0.1);color:#880E4F;} &.cat-men{background:rgba(26,26,26,0.08);color:var(--black);} }
    .stock-badge { padding:0.2rem 0.625rem; font-size:0.75rem; font-weight:600; }
    .stock-ok{background:rgba(76,175,80,0.12);color:#388E3C;}
    .stock-low{background:rgba(255,152,0,0.15);color:#E65100;}
    .stock-out{background:rgba(229,57,53,0.12);color:#C62828;}
    .status-dot { font-size:0.75rem; font-weight:600; display:flex; align-items:center; gap:0.35rem; &::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor;} &.status-active{color:#388E3C;} &.status-inactive{color:#C62828;} }
    .action-btns { display:flex; gap:0.375rem; align-items:center; flex-wrap:wrap; }
    .icon-btn { width:32px; height:32px; display:flex; align-items:center; justify-content:center; background:none; border:1px solid var(--gray-200); cursor:pointer; color:var(--gray-400); transition:all 0.2s; &:hover{border-color:var(--gold);color:var(--gold);} &--danger:hover{border-color:var(--black);color:var(--black);} }
    .stock-toggle-btn {
      width: auto; padding: 0 0.625rem; gap: 0.3rem; font-size: 0.7rem; font-weight: 700;
      letter-spacing: 0.06em; text-transform: uppercase;
      background: rgba(76,175,80,0.1); border-color: rgba(76,175,80,0.4); color: #388E3C;
      &:hover { background: rgba(76,175,80,0.18); border-color: #4CAF50; color: #2e7d32; }
      &--out {
        background: rgba(229,57,53,0.1); border-color: rgba(229,57,53,0.4); color: #C62828;
        &:hover { background: rgba(229,57,53,0.18); border-color: #E53935; color: #b71c1c; }
      }
    }
    .stock-btn-label { white-space: nowrap; }
    .empty-row { text-align:center; padding:2rem; color:var(--gray-400); }
    .table-footer { padding:0.75rem 1rem; border-top:1px solid var(--gray-200); font-size:0.8125rem; color:var(--gray-400); }

    /* Modal */
    .admin-modal {
      position:fixed; top:50%; left:50%; transform:translate(-50%,-50%);
      background:var(--cream-light); z-index:var(--z-modal);
      width:96vw; max-width:1000px; max-height:92vh;
      display:flex; flex-direction:column;
      border:1px solid var(--gray-200); box-shadow:var(--shadow-xl);
      &--sm{ max-width:400px; }
    }
    .modal-header {
      display:flex; justify-content:space-between; align-items:center;
      padding:1rem 1.5rem; border-bottom:1px solid var(--gray-200); flex-shrink:0;
      h2{font-family:var(--font-heading);font-size:var(--text-2xl);}
      button{background:none;border:none;cursor:pointer;color:var(--black);}
    }
    .modal-body {
      padding:1.25rem 1.5rem; overflow-y:auto; flex:1;
      p{font-size:0.875rem;color:var(--gray-500);}
    }
    .modal-footer {
      padding:0.875rem 1.5rem; border-top:1px solid var(--gray-200);
      display:flex; justify-content:flex-end; gap:0.75rem; flex-shrink:0;
    }
    .form-grid {
      display:grid;
      grid-template-columns:repeat(3, 1fr);
      gap:1rem;
    }
    .form-full  { grid-column:1/-1; }
    .form-half  { grid-column:span 2; }
    .form-select {
      width:100%; padding:0.625rem 0.875rem; border:1px solid var(--gray-300);
      background:var(--cream); font-size:0.875rem; outline:none;
      &:focus{border-color:var(--gold);}
    }
    .check-label { display:flex; align-items:center; gap:0.5rem; cursor:pointer; font-size:0.875rem; }

    /* Left/Right split inside modal body */
    .modal-two-col { display:grid; grid-template-columns:280px 1fr; gap:1.25rem; }
    .modal-left { display:flex; flex-direction:column; gap:1rem; }
    .modal-right { display:grid; grid-template-columns:1fr 1fr; gap:1rem; align-content:start; }
    .span-2 { grid-column:1/-1; }
  `]
})
export class AdminProductsComponent implements OnInit {
  private productApi = inject(ProductApiService);
  private cache      = inject(ProductCacheService);
  private toast      = inject(ToastService);

  products         = signal<ApiProduct[]>([]);
  loading          = signal(false);
  saving           = signal(false);
  bulkDeleting     = signal(false);
  totalCount       = signal(0);
  imgDragOver      = false;
  modalOpen        = signal(false);
  editMode         = signal(false);
  deleteId         = signal<number | null>(null);
  bulkDeleteOpen   = signal(false);
  selectedIds      = signal<Set<number>>(new Set());
  searchTerm       = '';
  newColor         = '#C9A84C';
  newColorText     = '';
  availableSizes   = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];

  isSizeSelected(size: string): boolean {
    const sizes = String(this.formProduct.sizesStr || '').split(',').map((s: string) => s.trim());
    return sizes.includes(size);
  }

  toggleSize(size: string) {
    const sizes = String(this.formProduct.sizesStr || '').split(',').map((s: string) => s.trim()).filter(Boolean);
    const idx = sizes.indexOf(size);
    if (idx >= 0) sizes.splice(idx, 1);
    else sizes.push(size);
    this.formProduct.sizesStr = sizes.join(',');
  }

  onStitchChange(val: string) {
    if (val === 'unstitched') {
      this.formProduct.sizesStr = '';
    } else if (!this.formProduct.sizesStr) {
      this.formProduct.sizesStr = 'S,M,L,XL';
    }
  }

  formProduct: any = this.blankForm();

  private blankForm() {
    return {
      name: '', categoryId: 1, price: 0, stock: 10, description: '',
      subCategory: '', sku: '', sizesStr: 'S,M,L,XL',
      isNew: false, isFeatured: false, isOnSale: false,
      originalPrice: null, discountPercent: null,
      stitchType: '',
      images: [] as string[],
      colorsArr: [] as string[]
    };
  }

  ngOnInit() { this.loadProducts(); }

  loadProducts() {
    this.loading.set(true);
    this.productApi.getAll({ search: this.searchTerm || undefined, pageSize: 50 }).subscribe({
      next: res => {
        this.products.set(res.items);
        this.totalCount.set(res.totalCount);
        this.loading.set(false);
        // Also update cache so public pages stay fresh
        this.cache.refresh();
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Failed to load products.');
      }
    });
  }

  // ── Selection ────────────────────────────────────────────────
  isAllSelected(): boolean {
    return this.products().length > 0 && this.selectedIds().size === this.products().length;
  }

  isIndeterminate(): boolean {
    return this.selectedIds().size > 0 && this.selectedIds().size < this.products().length;
  }

  toggleSelectAll(e: Event) {
    const checked = (e.target as HTMLInputElement).checked;
    if (checked) {
      this.selectedIds.set(new Set(this.products().map(p => p.id)));
    } else {
      this.selectedIds.set(new Set());
    }
  }

  toggleSelect(id: number) {
    const current = new Set(this.selectedIds());
    current.has(id) ? current.delete(id) : current.add(id);
    this.selectedIds.set(current);
  }

  clearSelection() { this.selectedIds.set(new Set()); }

  // ── Bulk Delete ──────────────────────────────────────────────
  bulkDeleteConfirm() { this.bulkDeleteOpen.set(true); }

  confirmBulkDelete() {
    const ids = Array.from(this.selectedIds());
    if (!ids.length) return;
    this.bulkDeleting.set(true);

    const deleteNext = (index: number) => {
      if (index >= ids.length) {
        this.toast.success(`${ids.length} product${ids.length > 1 ? 's' : ''} deleted`);
        this.bulkDeleteOpen.set(false);
        this.bulkDeleting.set(false);
        this.selectedIds.set(new Set());
        // Reload from DB to get fresh state
        this.cache.refresh();
        this.loadProducts();
        return;
      }
      this.productApi.delete(ids[index]).subscribe({
        next: () => {
          // Remove from local list immediately
          this.products.update(list => list.filter(p => p.id !== ids[index]));
          this.totalCount.update(n => n - 1);
          deleteNext(index + 1);
        },
        error: () => { this.toast.error(`Failed to delete product ${ids[index]}`); deleteNext(index + 1); }
      });
    };
    deleteNext(0);
  }

  getStockClass(stock: number): string {
    if (stock > 10) return 'stock-badge stock-ok';
    if (stock > 0)  return 'stock-badge stock-low';
    return 'stock-badge stock-out';
  }

  onSearch() { this.loadProducts(); }

  openAddModal() {
    this.editMode.set(false);
    this.formProduct = this.blankForm();
    this.modalOpen.set(true);
  }

  editProduct(p: ApiProduct) {
    this.editMode.set(true);
    this.formProduct = {
      ...p,
      categoryId:    p.categoryId,
      sizesStr:      p.sizes?.join(',') || 'S,M,L,XL',
      images:        [...(p.images || [])],
      colorsArr:     [...(p.colors || [])],
      isOnSale:      !!(p.originalPrice && p.originalPrice > p.price),
      originalPrice: p.originalPrice || null,
      stitchType:    (p as any).stitchType || (p.tags?.find((t: string) => ['stitched','unstitched','semi-stitched','readymade'].includes(t)) ?? ''),
      discountPercent: (p as any).discountPercent || null,
    };
    this.modalOpen.set(true);
  }

  // ── Sale toggle ──────────────────────────────────────────────
  onSaleToggle(checked: boolean) {
    if (!checked) this.formProduct.originalPrice = null;
  }

  // ── SKU auto-generation ──────────────────────────────────────
  onNameChange(name: string) {
    if (!this.editMode()) {
      this.formProduct.sku = this.generateSku(name, this.formProduct.categoryId);
    }
  }

  onCategoryChange(catId: number) {
    if (!this.editMode()) {
      this.formProduct.sku = this.generateSku(this.formProduct.name, catId);
    }
  }

  regenSku() {
    this.formProduct.sku = this.generateSku(this.formProduct.name, this.formProduct.categoryId);
  }

  private generateSku(name: string, categoryId: number): string {
    const prefix = +categoryId === 2 ? 'MF' : 'WF';
    const words  = (name || '').trim().split(/\s+/).filter(Boolean);
    const abbr   = words.length >= 2
      ? (words[0][0] + words[1][0]).toUpperCase()
      : (words[0] || 'XX').substring(0, 2).toUpperCase();
    const num    = String(Math.floor(Math.random() * 900) + 100);
    return `${prefix}-${abbr}${num}`;
  }

  // ── Color management ─────────────────────────────────────────
  addColor() {
    const c = (this.newColor || '#000000').toUpperCase();
    if (!this.formProduct.colorsArr.includes(c)) {
      this.formProduct.colorsArr = [...this.formProduct.colorsArr, c];
    }
  }

  addColorFromText() {
    const raw = (this.newColorText || this.newColor || '').trim();
    if (!raw) return;
    const c = raw.toUpperCase();
    if (!this.formProduct.colorsArr.includes(c)) {
      this.formProduct.colorsArr = [...this.formProduct.colorsArr, c];
    }
    this.newColorText = '';
  }

  removeColor(idx: number) {
    this.formProduct.colorsArr = this.formProduct.colorsArr.filter((_: string, i: number) => i !== idx);
  }

  // ── Image handling inside modal ──────────────────────────────
  onImgDragOver(e: DragEvent) { e.preventDefault(); this.imgDragOver = true; }

  onImgDrop(e: DragEvent) {
    e.preventDefault();
    this.imgDragOver = false;
    this.readImageFiles(Array.from(e.dataTransfer?.files || []));
  }

  onImgFileSelect(e: Event) {
    this.readImageFiles(Array.from((e.target as HTMLInputElement).files || []));
    (e.target as HTMLInputElement).value = '';
  }

  private readImageFiles(files: File[]) {
    const imgs = files.filter(f => f.type.startsWith('image/'));
    imgs.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => {
        const dataUrl = ev.target?.result as string;
        // Compress via canvas — max 800px wide, 80% quality
        const img = new Image();
        img.onload = () => {
          const MAX = 800;
          const scale = img.width > MAX ? MAX / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width  = Math.round(img.width  * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.80);
          this.formProduct.images = [...(this.formProduct.images || []), compressed];
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
    if (imgs.length) this.toast.success(`${imgs.length} image(s) added`);
  }

  removeImage(idx: number) {
    this.formProduct.images = this.formProduct.images.filter((_: string, i: number) => i !== idx);
  }

  // ── Save ─────────────────────────────────────────────────────
  saveProduct() {
    if (!this.formProduct.name?.trim()) {
      this.toast.error('Product name is required.');
      return;
    }

    const sizes = String(this.formProduct.sizesStr || 'S,M,L,XL')
      .split(',').map((s: string) => s.trim()).filter(Boolean);

    const payload = {
      name:        this.formProduct.name.trim(),
      description: this.formProduct.description  || '',
      price:       +this.formProduct.price        || 0,
      categoryId:  +this.formProduct.categoryId   || 1,
      subCategory: this.formProduct.subCategory   || '',
      sku:         this.formProduct.sku           || this.generateSku(this.formProduct.name, this.formProduct.categoryId),
      stock:       +this.formProduct.stock        || 0,
      sizes,
      colors:  this.formProduct.colorsArr || [],
      images:  this.formProduct.images    || [],
      tags:    this.formProduct.stitchType
               ? [this.formProduct.stitchType, ...(this.formProduct.tags || []).filter((t: string) => !['stitched','unstitched','semi-stitched','readymade'].includes(t))]
               : (this.formProduct.tags || []),
      isNew:          !!this.formProduct.isNew,
      isFeatured:     !!this.formProduct.isFeatured,
      originalPrice:  this.formProduct.originalPrice  ? +this.formProduct.originalPrice  : null,
      discountPercent: this.formProduct.discountPercent ? +this.formProduct.discountPercent : null,
      isActive:    true,
      isInStock:   true
    };

    this.saving.set(true);

    if (this.editMode() && this.formProduct.id) {
      this.productApi.update(this.formProduct.id, payload).subscribe({
        next: () => {
          this.toast.success('Product updated');
          this.modalOpen.set(false);
          this.saving.set(false);
          this.cache.refresh();
          this.loadProducts();
        },
        error: () => { this.toast.error('Failed to update product.'); this.saving.set(false); }
      });
    } else {
      this.productApi.create(payload).subscribe({
        next: () => {
          this.toast.success('Product added');
          this.modalOpen.set(false);
          this.saving.set(false);
          this.cache.refresh();
          this.loadProducts();
        },
        error: () => { this.toast.error('Failed to add product.'); this.saving.set(false); }
      });
    }
  }

  // ── Delete ───────────────────────────────────────────────────
  deleteProduct(id: number) { this.deleteId.set(id); }

  toggleStock(product: ApiProduct) {
    this.productApi.toggleStock(product.id).subscribe({
      next: (res) => {
        this.products.set(
          this.products().map(p =>
            p.id === product.id ? { ...p, isInStock: res.isInStock } : p
          )
        );
        this.toast.success(res.isInStock
          ? `"${product.name}" marked In Stock ✓`
          : `"${product.name}" marked Out of Stock`
        );
      },
      error: () => this.toast.error('Failed to update stock status.')
    });
  }

  confirmDelete() {
    const id = this.deleteId();
    if (id !== null) {
      this.productApi.delete(id).subscribe({
        next: () => {
          // Remove immediately from local list
          this.products.update(list => list.filter(p => p.id !== id));
          this.totalCount.update(n => n - 1);
          this.toast.info('Product deleted');
          this.deleteId.set(null);
          // Refresh DB data and cache in background
          this.cache.refresh();
          this.loadProducts();
        },
        error: () => this.toast.error('Failed to delete product.')
      });
    }
  }
}
