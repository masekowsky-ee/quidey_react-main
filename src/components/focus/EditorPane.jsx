import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectFocusTask, setFocusTask } from '../../features/session/sessionAction';
import { clearCardNote } from '../../features/home/cardNote';
import { deleteTaskAsking, updateTaskProps } from '../../features/tasks/taskAction';
import { titleOf } from '../../features/notes/notes';
import { tabKey } from '../../features/focus/workspace';
import { showToast } from '../../features/toast/toast';
import { fill } from '../../features/helperFunction';
import { useTranslation } from '../../i18n/useTranslation';
import NoteEditor from '../notes/NoteEditor.jsx';
import TaskEditor from '../calendar/TaskEditor.jsx';
import SessionNotes from './SessionNotes.jsx';
import Icon from '../icons.jsx';
import styles from './FocusRoom.module.css';

// A task open in the editor pane: tick it off, put it in focus, and every field of the calendar's
// editor in place. Saving keeps the tab open (the editor starts again from the saved task).
function TaskTab({ task, onClose }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const focusTask = useSelector(selectFocusTask);
    const [version, setVersion] = useState(0);
    const failed = () => dispatch(showToast(t('friendError_generic'), 'error'));
    const save = async (changes) => {
        try {
            await dispatch(updateTaskProps(changes, task));
            setVersion(v => v + 1);
            dispatch(showToast(t('workspaceSaved'), 'success'));
            return true;
        } catch { failed(); return false; }
    };
    const remove = async () => {
        try {
            if (await dispatch(deleteTaskAsking(task)) === false) return false;
            onClose();
            return true;
        } catch { failed(); return false; }
    };

    return (
        <div className={styles.taskTab}>
            {task.kind !== 'event' &&
                <div className={styles.taskTabHead}>
                    <label className={styles.taskTabDone}>
                        <input type="checkbox" checked={Boolean(task.done)} onChange={() => dispatch(updateTaskProps({ done: !task.done }, task)).catch(failed)} />
                        <span>{t('workspaceTaskDone')}</span>
                    </label>
                    {!task.done &&
                        <button type="button" className={styles.ghostLink} aria-pressed={focusTask?.id === task.id}
                            onClick={() => { clearCardNote(); dispatch(setFocusTask(task)); }}>
                            <Icon name="focus" size={15} /> {focusTask?.id === task.id ? t('workspaceInFocus') : t('workspaceFocus')}
                        </button>}
                </div>}
            <TaskEditor key={`${task.id}-${version}`} task={task} onSave={save} onCancel={onClose} onDelete={remove} />
        </div>
    );
}

// The workspace's editor pane: the session note always first, then what was opened from the
// collection pane as tabs (notes and tasks), each closable. tabs: { tabs, active } (workspace.js).
export default function EditorPane({ tabs, onSelect, onClose, notesApi, goal, focusTask }) {
    const { t } = useTranslation();
    const allTasks = useSelector(state => state.task.tasks);
    const find = (tab) => (tab.kind === 'note' ? notesApi.notes?.find(note => note.id === tab.id) : allTasks.find(task => task.id === tab.id));
    const labelOf = (tab) => {
        const item = find(tab);
        if (!item) return notesApi.notes === null && tab.kind === 'note' ? '…' : t('workspaceGone');
        return tab.kind === 'note' ? titleOf(item) || t('noteUntitled') : item.name;
    };
    const active = tabs.tabs.find(tab => tabKey(tab) === tabs.active) ?? null;
    const item = active && find(active);

    return (
        <div className={styles.paneBody}>
            <div className={styles.tabs} role="tablist" aria-label={t('workspaceEditor')}>
                <button type="button" role="tab" id="tab-session" aria-selected={tabs.active === 'session'} aria-controls="tab-panel"
                    className={styles.tab} onClick={() => onSelect('session')}>
                    <Icon name="note" size={14} /> {t('sessionNotesTitle')}
                </button>
                {tabs.tabs.map(tab => {
                    const key = tabKey(tab);
                    const label = labelOf(tab);
                    return (
                        <span key={key} className={styles.tabWrap} data-active={tabs.active === key || undefined}>
                            <button type="button" role="tab" id={`tab-${key}`} aria-selected={tabs.active === key} aria-controls="tab-panel"
                                className={styles.tab} onClick={() => onSelect(key)}>
                                <Icon name={tab.kind === 'note' ? 'note' : 'check'} size={14} /> <span className={styles.tabLabel}>{label}</span>
                            </button>
                            <button type="button" className={styles.tabClose} onClick={() => onClose(key)}
                                aria-label={fill(t('workspaceCloseTab'), { name: label })} title={t('close')}>
                                <Icon name="close" size={12} />
                            </button>
                        </span>
                    );
                })}
            </div>
            <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tabs.active}`} className={styles.tabPanel}>
                {!active
                    ? <SessionNotes goal={goal} focusTask={focusTask} />
                    : !item
                        ? <p className={styles.toolHint}>{notesApi.notes === null && active.kind === 'note' ? '…' : t('workspaceGoneHint')}</p>
                        : active.kind === 'note'
                            ? <NoteEditor key={item.id} note={item} focusTask={focusTask} onChange={notesApi.merge}
                                onDelete={async () => { if (await notesApi.remove(item.id)) onClose(tabs.active); }}
                                onClose={() => onClose(tabs.active)} />
                            : <TaskTab key={item.id} task={item} onClose={() => onClose(tabs.active)} />}
            </div>
        </div>
    );
}
