import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useLocation } from 'react-router-dom';
import { useCalm } from '../../features/focus/calm';
import { runsInBrowser } from '../../features/pwa/install';
import { selectFocusTask } from '../../features/session/sessionAction';
import { stopNoise } from '../../features/focus/noise';
import { useNotes } from '../../features/notes/useNotes';
import {
    PANES, cleanLayout, cleanTabs, closePane, closeTab, movePane, openPane, openTab, resizePair, visiblePanes,
} from '../../features/focus/workspace';
import { DESKTOP_QUERY, useMediaQuery } from '../../features/layout/breakpoints';
import { useTranslation } from '../../i18n/useTranslation';
import FocusGoal from './FocusGoal.jsx';
import FocusTimer, { MiniTimer } from './FocusTimer.jsx';
import FocusSettingsSheet from './FocusSettingsSheet.jsx';
import CollectionPane from './CollectionPane.jsx';
import EditorPane from './EditorPane.jsx';
import { RoundRecap } from './StudyTools.jsx';
import { useStored } from '../../features/focus/useStored';
import Icon from '../icons.jsx';
import styles from './FocusRoom.module.css';

// Full screen: nothing but the Fokusraum (Escape leaves it). Only in a browser tab: the Android
// app and the installed web app have no browser bars to hide.
function useFullscreen() {
    const [full, setFull] = useState(() => typeof document !== 'undefined' && Boolean(document.fullscreenElement));
    useEffect(() => {
        const update = () => setFull(Boolean(document.fullscreenElement));
        document.addEventListener('fullscreenchange', update);
        return () => document.removeEventListener('fullscreenchange', update);
    }, []);
    const supported = runsInBrowser() && typeof document !== 'undefined' && Boolean(document.documentElement.requestFullscreen);
    const toggle = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
    return { full, toggle, supported };
}

const KEY_STEP_PX = 24;

// The border between two panes: dragged with the mouse / a finger, or moved with the arrow keys
function Divider({ left, right, onResize, label }) {
    const start = useRef(null);
    const down = (e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = e.clientX;
    };
    const move = (e) => {
        if (start.current == null) return;
        const dx = e.clientX - start.current;
        if (dx) { onResize(left, right, dx); start.current = e.clientX; }
    };
    const up = () => { start.current = null; };
    const key = (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); onResize(left, right, -KEY_STEP_PX); }
        if (e.key === 'ArrowRight') { e.preventDefault(); onResize(left, right, KEY_STEP_PX); }
    };
    return (
        <div role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0} className={styles.divider}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} />
    );
}

// The Fokusraum (/focus) as a workspace: the timer (goal, timer, the recap in a break), a collection
// to work through and an editor with tabs (the session note, then notes and tasks opened from the
// collection). From 1100px side by side, each pane can be made wider, moved and closed (the layout is
// kept on this device); narrower one at a time with a switcher and the timer as a slim bar on top.
// Everything else (today's numbers, Pomodoro lengths, focus sounds, study methods, the thought
// parking lot, routines, full screen) sits behind "Fokus-Einstellungen".
export default function FocusRoom() {
    const { t } = useTranslation();
    const task = useSelector(selectFocusTask);
    const [goal, setGoal] = useStored('focusIntent', '');
    const [notesVersion, setNotesVersion] = useState(0);
    const [settings, setSettings] = useState(false);
    const [storedLayout, setLayout] = useStored('focusLayout', null);
    const [storedTabs, setTabs] = useStored('focusTabs', null);
    const [view, setView] = useState('timer');
    const desktop = useMediaQuery(DESKTOP_QUERY);
    const notesApi = useNotes();
    const paneRefs = useRef({});
    const fullscreen = useFullscreen();
    const calm = useCalm(useLocation().pathname);

    useEffect(() => () => stopNoise(), []);

    const layout = cleanLayout(storedLayout);
    const tabs = cleanTabs(storedTabs);
    const shown = desktop ? visiblePanes(layout) : [view];

    const open = (item) => {
        setTabs(openTab(tabs, item));
        if (!desktop) setView('editor');
        else if (layout.hidden.includes('editor')) setLayout(openPane(layout, 'editor'));
    };
    const resize = (left, right, dx) => {
        const leftPx = paneRefs.current[left]?.getBoundingClientRect().width ?? 0;
        const rightPx = paneRefs.current[right]?.getBoundingClientRect().width ?? 0;
        if (leftPx && rightPx) setLayout(resizePair(layout, left, right, leftPx, rightPx, dx));
    };

    const title = (id) => t(`workspacePane_${id}`);
    const body = (id) => {
        if (id === 'timer') {
            return (
                <div className={styles.paneBody}>
                    <FocusGoal goal={goal} onGoal={setGoal} task={task} />
                    <FocusTimer />
                    <RoundRecap focusTask={task} onSaved={() => setNotesVersion(v => v + 1)} />
                </div>
            );
        }
        if (id === 'collection') return <CollectionPane notesApi={notesApi} onOpen={open} />;
        return (
            <EditorPane key={notesVersion} tabs={tabs} notesApi={notesApi} goal={goal} focusTask={task}
                onSelect={(key) => setTabs({ ...tabs, active: key })} onClose={(key) => setTabs(closeTab(tabs, key))} />
        );
    };

    return (
        <div className={styles.page} data-part="focus-room">
            <header className={styles.head}>
                <h1 className={styles.title}>{t('focusRoom')}</h1>
                <div className={styles.headActions}>
                    {desktop && layout.hidden.map(id => (
                        <button key={id} type="button" className={styles.ghostLink} onClick={() => setLayout(openPane(layout, id))}>
                            <Icon name="plus" size={16} /> {title(id)}
                        </button>
                    ))}
                    {/* calm mode hides the navigation while the round runs: the one way out */}
                    {calm && <Link to="/" className={styles.ghostLink}><Icon name="release" size={16} /> {t('focusCalmLeave')}</Link>}
                    <button type="button" className={styles.ghostLink} onClick={() => setSettings(true)} aria-haspopup="dialog" data-tip="focus-settings">
                        <Icon name="settings" size={16} /> {t('focusSettings')}
                    </button>
                </div>
            </header>

            {!desktop && (
                <>
                    {view !== 'timer' && <MiniTimer onExpand={() => setView('timer')} />}
                    <div className={styles.segmented} role="tablist" aria-label={t('workspaceViews')} data-tip="focus-workspace">
                        {PANES.map(id => (
                            <button key={id} type="button" role="tab" aria-selected={view === id}
                                className={view === id ? styles.segmentActive : undefined} onClick={() => setView(id)}>
                                {title(id)}
                            </button>
                        ))}
                    </div>
                </>
            )}

            <div className={styles.workspace} data-tip={desktop ? 'focus-workspace' : undefined}>
                {shown.map((id, index) => (
                    <PaneFrame key={id} id={id} title={title(id)} desktop={desktop} size={layout.sizes[id]}
                        paneRef={(el) => { paneRefs.current[id] = el; }}
                        divider={desktop && index > 0 &&
                            <Divider left={shown[index - 1]} right={id} onResize={resize}
                                label={`${title(shown[index - 1])} | ${title(id)}`} />}
                        onLeft={desktop && index > 0 ? () => setLayout(movePane(layout, id, -1)) : null}
                        onRight={desktop && index < shown.length - 1 ? () => setLayout(movePane(layout, id, 1)) : null}
                        onClose={desktop && shown.length > 1 ? () => setLayout(closePane(layout, id)) : null}>
                        {body(id)}
                    </PaneFrame>
                ))}
            </div>

            {settings && <FocusSettingsSheet onClose={() => setSettings(false)} fullscreen={fullscreen} />}
        </div>
    );
}

// One pane: its name, move left / right and close (wide screens), then what it holds. Its width is
// its share (size) of the row; the divider before it sits between it and the pane on its left.
function PaneFrame({ id, title, desktop, size, paneRef, divider, onLeft, onRight, onClose, children }) {
    const { t } = useTranslation();
    return (
        <>
            {divider}
            <section ref={paneRef} className={styles.pane} aria-labelledby={`pane-${id}`} data-pane={id}
                style={desktop ? { flexGrow: size } : undefined}>
                {desktop && (
                    <div className={styles.paneHead}>
                        <h2 id={`pane-${id}`} className={styles.cardLabel}>{title}</h2>
                        <div className={styles.paneActions}>
                            {onLeft && <button type="button" className={styles.paneBtn} onClick={onLeft} aria-label={`${t('workspaceMoveLeft')}: ${title}`} title={t('workspaceMoveLeft')}>
                                <Icon name="chevronDown" size={14} className={styles.chevLeft} />
                            </button>}
                            {onRight && <button type="button" className={styles.paneBtn} onClick={onRight} aria-label={`${t('workspaceMoveRight')}: ${title}`} title={t('workspaceMoveRight')}>
                                <Icon name="chevronDown" size={14} className={styles.chevRight} />
                            </button>}
                            {onClose && <button type="button" className={styles.paneBtn} onClick={onClose} aria-label={`${t('workspaceClosePane')}: ${title}`} title={t('workspaceClosePane')}>
                                <Icon name="close" size={14} />
                            </button>}
                        </div>
                    </div>
                )}
                {!desktop && <h2 id={`pane-${id}`} className={styles.srOnly}>{title}</h2>}
                {children}
            </section>
        </>
    );
}
