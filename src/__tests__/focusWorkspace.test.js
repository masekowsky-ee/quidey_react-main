import { describe, it, expect } from 'vitest'
import {
    cleanLayout, visiblePanes, movePane, closePane, openPane, resizePair, cleanTabs, openTab, closeTab, startCollection, MIN_PANE_PX,
} from '../features/focus/workspace'

describe('the Fokusraum workspace layout', () => {
    it('falls back to the default for anything stored that no longer fits, and keeps one pane open', () => {
        expect(cleanLayout(null).order).toEqual(['timer', 'collection', 'editor'])
        expect(cleanLayout({ order: ['timer', 'timer', 'editor'] }).order).toEqual(['timer', 'collection', 'editor'])
        expect(cleanLayout({ hidden: ['timer', 'collection', 'editor', 'x'] }).hidden).toEqual(['timer', 'collection'])
        expect(cleanLayout({ sizes: { timer: -1, editor: 2 } }).sizes).toEqual({ timer: 1, collection: 1, editor: 2 })
    })

    it('moves, closes and opens panes among the open ones', () => {
        let layout = cleanLayout(null)
        layout = movePane(layout, 'editor', -1)
        expect(visiblePanes(layout)).toEqual(['timer', 'editor', 'collection'])
        expect(movePane(layout, 'timer', -1)).toBe(layout)
        layout = closePane(layout, 'editor')
        expect(visiblePanes(layout)).toEqual(['timer', 'collection'])
        // the timer swaps past the closed editor with the collection
        expect(visiblePanes(movePane(layout, 'timer', 1))).toEqual(['collection', 'timer'])
        layout = closePane(closePane(layout, 'timer'), 'collection')
        expect(visiblePanes(layout)).toEqual(['collection'])
        expect(visiblePanes(openPane(layout, 'editor'))).toEqual(['editor', 'collection'])
    })

    it('a dragged border shares the room of both panes, never below the minimum', () => {
        const layout = cleanLayout(null)
        const wider = resizePair(layout, 'timer', 'collection', 400, 400, 100)
        expect(wider.sizes.timer / (wider.sizes.timer + wider.sizes.collection)).toBeCloseTo(500 / 800)
        expect(wider.sizes.timer + wider.sizes.collection).toBeCloseTo(2)
        const squeezed = resizePair(layout, 'timer', 'collection', 400, 400, -1000)
        expect(squeezed.sizes.timer / 2 * 800).toBeCloseTo(MIN_PANE_PX)
    })
})

describe('the editor pane tabs', () => {
    it('opens a tab once and shows it, closing the shown one shows its neighbour', () => {
        let tabs = cleanTabs({ tabs: [{ kind: 'note', id: 1 }, { kind: 'bad', id: 2 }], active: 'task-9' })
        expect(tabs).toEqual({ tabs: [{ kind: 'note', id: 1 }], active: 'session' })
        tabs = openTab(tabs, { kind: 'task', id: 5 })
        tabs = openTab(tabs, { kind: 'note', id: 1 })
        expect(tabs).toEqual({ tabs: [{ kind: 'note', id: 1 }, { kind: 'task', id: 5 }], active: 'note-1' })
        expect(closeTab(tabs, 'note-1')).toEqual({ tabs: [{ kind: 'task', id: 5 }], active: 'task-5' })
        expect(closeTab(closeTab(tabs, 'note-1'), 'task-5')).toEqual({ tabs: [], active: 'session' })
    })
})

describe('the collection the pane starts with', () => {
    const collections = [
        { id: 1, items: [] },
        { id: 2, items: [{ kind: 'task', id: 7 }] },
        { id: 3, items: [], plannedTaskIds: [8] },
    ]
    it('is the one holding the task in focus, else the last one, else the first', () => {
        expect(startCollection(collections, { id: 7 }, 1)).toBe(2)
        expect(startCollection(collections, { id: 8 }, 1)).toBe(3)
        expect(startCollection(collections, { id: 9 }, 3)).toBe(3)
        expect(startCollection(collections, null, 99)).toBe(1)
        expect(startCollection([], null, 1)).toBe(null)
    })
})
