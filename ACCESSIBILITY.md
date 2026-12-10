# Accessibility Compliance — Lost & Found Detective

Target standard: **WCAG 2.2 AA**

## Implemented Controls

1. **Semantic Landmarks & Heading Hierarchy:**
   - Every view renders inside `<header>`, `<nav aria-label="Main navigation">`, `<main id="main-content">`, `<section>`, `<article>`, and `<footer>`.
   - Each page uses a single `<h1>` followed by logical `<h2>` and `<h3>` headings.
2. **Skip Link & Keyboard Navigation:**
   - A skip-to-content link (`Skip to main content`) is the first focusable element in `Layout.tsx`.
   - All actions use native `<button>` or `<Link>` elements; visible `:focus-visible` outlines (`2px solid #0891b2`) are enforced globally in `frontend/src/index.css`.
3. **ARIA & Live Announcements:**
   - Validation and API errors use `role="alert"`.
   - Multi-step report analysis and verification outcomes use `aria-live="polite"` and `role="status"`.
   - Signal compatibility bars expose `role="progressbar"`, `aria-label`, `aria-valuenow`, `aria-valuemin`, and `aria-valuemax`.
4. **Forms & Touch Targets:**
   - Every form input has an explicit `<label htmlFor="...">` or `aria-label` and `aria-describedby` where helper text exists.
   - Primary buttons and navigation links enforce `min-h-[44px]` (and `min-w-[44px]` for icon buttons) to meet 44×44 CSS pixel touch-target guidelines.
5. **Reduced Motion & Contrast:**
   - `@media (prefers-reduced-motion: reduce)` disables transitions and animations in `frontend/src/index.css`.
   - High-contrast `#0B1324` / `#0F172A` text on `#F8FAFC` / `#FFFFFF` surfaces; status badges always pair colour with explicit text labels.
