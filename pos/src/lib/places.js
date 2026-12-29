// Where a stock item is kept (inv_stock_items.places). Used by server and screens.
export const PLACES = [['warehouse', 'Warehouse'], ['central', 'Central kitchen'], ['satellite', 'Satellite kitchen'], ['branch', 'Branches (where food is sold)']]

export const keptAt = (item, kind) => !item.places || item.places.includes(kind)

// Shown at a place when it is kept there, or when there is still some of it there.
export const shownAt = (item, kind, onHand) => keptAt(item, kind) || Number(onHand || 0) !== 0
