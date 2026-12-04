// The Fokusraum as a workspace: up to three panes side by side (timer, a collection, an editor
// with tabs), their order, which are closed and their widths, kept on this device (localStorage
// focusLayout). Tabs open in the editor: focusTabs; the collection last open: focusCollection.

export const PANES = ['timer', 'collection', 'editor'];
export const MIN_PANE_PX = 260;
const DEFAULT_LAYOUT = { order: PANES, hidden: [], sizes: { timer: 1, collection: 1, editor: 1.4 } };

// a stored layout as far as it still makes sense; anything else falls back to the default
export function cleanLayout(value) {
    const order = Array.isArray(value?.order) && value.order.length === PANES.length && PANES.every(id => value.order.includes(id))
        ? value.order : DEFAULT_LAYOUT.order;
    const hidden = Array.isArray(value?.hidden) ? value.hidden.filter(id => PANES.includes(id)) : [];
    const sizes = Object.fromEntries(PANES.map(id => {
        const size = Number(value?.sizes?.[id]);
        return [id, Number.isFinite(size) && size > 0 ? size : DEFAULT_LAYOUT.sizes[id]];
    }));
    // one pane always stays open
    return { order, hidden: hidden.length >= PANES.length ? hidden.slice(0, PANES.length - 1) : hidden, sizes };
}

export const visiblePanes = (layout) => layout.order.filter(id => !layout.hidden.includes(id));

// a pane one place to the left (-1) or right (+1) among the open ones
export function movePane(layout, id, step) {
    const shown = visiblePanes(layout);
    const at = shown.indexOf(id);
    const other = shown[at + step];
    if (at < 0 || !other) return layout;
    const order = [...layout.order];
    const a = order.indexOf(id);
    const b = order.indexOf(other);
    [order[a], order[b]] = [order[b], order[a]];
    return { ...layout, order };
}

export const closePane = (layout, id) => (visiblePanes(layout).length > 1 ? { ...layout, hidden: [...layout.hidden, id] } : layout);
export const openPane = (layout, id) => ({ ...layout, hidden: layout.hidden.filter(item => item !== id) });

// The border between two panes dragged by dx pixels: both keep their share of the room together,
// neither gets narrower than MIN_PANE_PX. leftPx / rightPx: their widths now.
export function resizePair(layout, left, right, leftPx, rightPx, dx) {
    const total = leftPx + rightPx;
    const nextLeft = Math.min(total - MIN_PANE_PX, Math.max(MIN_PANE_PX, leftPx + dx));
    const units = layout.sizes[left] + layout.sizes[right];
    return { ...layout, sizes: { ...layout.sizes, [left]: (units * nextLeft) / total, [right]: (units * (total - nextLeft)) / total } };
}

// Tabs of the editor pane: [{ kind: 'note' | 'task', id }], the session note is always there ('session').
export const tabKey = (tab) => (tab === 'session' ? 'session' : `${tab.kind}-${tab.id}`);
export function cleanTabs(value) {
    const tabs = Array.isArray(value?.tabs)
        ? value.tabs.filter(tab => (tab?.kind === 'note' || tab?.kind === 'task') && Number.isInteger(tab.id)).slice(0, 8)
        : [];
    const keys = ['session', ...tabs.map(tabKey)];
    return { tabs, active: keys.includes(value?.active) ? value.active : 'session' };
}
export function openTab(state, tab) {
    const key = tabKey(tab);
    const tabs = state.tabs.some(item => tabKey(item) === key) ? state.tabs : [...state.tabs, tab].slice(-8);
    return { tabs, active: key };
}
export function closeTab(state, key) {
    const at = state.tabs.findIndex(item => tabKey(item) === key);
    const tabs = state.tabs.filter(item => tabKey(item) !== key);
    if (state.active !== key) return { ...state, tabs };
    const neighbour = tabs[Math.max(0, at - 1)];
    return { tabs, active: neighbour ? tabKey(neighbour) : 'session' };
}

// Which collection the collection pane shows first: the one the task in focus is in (put in by
// hand, or planned for a subject's goal), else the last one, else the first.
export function startCollection(collections, focusTask, lastId) {
    if (focusTask && !focusTask.shared) {
        const holding = collections.find(c => c.items.some(item => item.kind === 'task' && item.id === focusTask.id))
            ?? collections.find(c => (c.plannedTaskIds ?? []).includes(focusTask.id));
        if (holding) return holding.id;
    }
    return collections.find(c => c.id === lastId)?.id ?? collections[0]?.id ?? null;
}
