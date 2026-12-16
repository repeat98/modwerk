import type { CSSProperties } from 'react'
import { CATEGORY_INKS } from '../catalog/module-sleeves'
import { LIBRARY_CATEGORIES } from '../catalog/library-classification'

// The logo of public/modwerk-mark.svg, drawn inline so its mod tile (the red square) can take the colour of the
// category being browsed. Outside a category it stays the brand red. Keep the shapes in step with the file.
// styles.css strokes every svg in currentColor for the icon set, so the filled tiles opt out with stroke="none"
// (as an image the file never met that rule); the frame sets its own stroke.
export function BrandMark({ category, size }: { category?: string; size: number }) {
  const known = LIBRARY_CATEGORIES.find(item => item === category)
  return <svg className="brand-mark" viewBox="1 1 58 58" width={size} height={size} aria-hidden="true" focusable="false" style={known ? { '--mark-tile': CATEGORY_INKS[known] } as CSSProperties : undefined}>
    <path d="M37 57H16A13 13 0 0 1 3 44V16A13 13 0 0 1 16 3H44A13 13 0 0 1 57 16V37" fill="none" stroke="#e9e3d6" strokeWidth="4" strokeLinecap="round" />
    <g fill="#e9e3d6" stroke="none">
      <rect x="11" y="11" width="10" height="10" rx="2.2" />
      <rect x="25" y="11" width="10" height="10" rx="2.2" />
      <rect x="39" y="11" width="10" height="10" rx="2.2" />
      <rect x="11" y="25" width="10" height="10" rx="2.2" />
      <rect x="25" y="25" width="10" height="10" rx="2.2" />
      <rect x="39" y="25" width="10" height="10" rx="2.2" />
      <rect x="11" y="39" width="10" height="10" rx="2.2" />
      <rect x="25" y="39" width="10" height="10" rx="2.2" />
    </g>
    <rect className="brand-mark-tile" x="45" y="45" width="12" height="12" rx="2.6" fill="#e0543a" stroke="none" />
  </svg>
}
