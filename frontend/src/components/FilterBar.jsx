import { CalendarRange, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';

export default function FilterBar() {
  const { filters, updateFilter, resetFilters, filterOptions, activeFilterCount } = useApp();
  const { products, categories, product_categories: productCategories, date_min: dateMin, date_max: dateMax } =
    filterOptions;

  const visibleProducts = filters.category
    ? products.filter((product) => productCategories[product] === filters.category)
    : products;

  return (
    <section className="filter-card card" aria-label="Data filters">
      <div className="filter-card-head">
        <div className="filter-card-title">
          <span className="filter-card-icon">
            <SlidersHorizontal size={16} />
          </span>
          <div>
            <strong>Filters</strong>
            <small>
              {activeFilterCount > 0
                ? `${activeFilterCount} filter${activeFilterCount > 1 ? 's' : ''} applied — charts, tables and reports update together.`
                : 'Showing the full dataset. Narrow by date, category or product.'}
            </small>
          </div>
        </div>
        {activeFilterCount > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
            <RotateCcw size={14} /> Clear filters
          </button>
        )}
      </div>

      <div className="filter-grid">
        <label className="field">
          <span className="field-label">
            <CalendarRange size={14} /> From date
          </span>
          <input
            type="date"
            value={filters.start_date}
            min={dateMin || undefined}
            max={filters.end_date || dateMax || undefined}
            onChange={(event) => updateFilter('start_date', event.target.value)}
          />
        </label>

        <label className="field">
          <span className="field-label">
            <CalendarRange size={14} /> To date
          </span>
          <input
            type="date"
            value={filters.end_date}
            min={filters.start_date || dateMin || undefined}
            max={dateMax || undefined}
            onChange={(event) => updateFilter('end_date', event.target.value)}
          />
        </label>

        <label className="field">
          <span className="field-label">Category</span>
          <select value={filters.category} onChange={(event) => updateFilter('category', event.target.value)}>
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="field-label">Product</span>
          <select value={filters.product} onChange={(event) => updateFilter('product', event.target.value)}>
            <option value="">All products</option>
            {visibleProducts.map((product) => (
              <option key={product} value={product}>
                {product}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
