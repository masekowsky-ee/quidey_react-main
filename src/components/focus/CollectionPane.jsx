import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { collectionContents, subjectsFirst, useCollections } from '../../features/collections/collections';
import { selectFocusTask, setFocusTask } from '../../features/session/sessionAction';
import { clearCardNote } from '../../features/home/cardNote';
import { updateTaskProps } from '../../features/tasks/taskAction';
import { taskColorAttr } from '../../features/tasks/taskColors';
import { titleOf } from '../../features/notes/notes';
import { dueText, fill } from '../../features/helperFunction';
import { startCollection } from '../../features/focus/workspace';
import { useStored } from '../../features/focus/useStored';
import { showToast } from '../../features/toast/toast';
import { useTranslation } from '../../i18n/useTranslation';
import { AddBar } from '../collections/Collections.jsx';
import Icon from '../icons.jsx';
import { Bone } from '../skeleton/Skeleton.jsx';
import list from '../collections/Collections.module.css';
import styles from './FocusRoom.module.css';

// The workspace's collection pane: pick a collection (the one the task in focus is in comes first),
// see its goals, tasks and notes, tick tasks off, put one in focus, open a task or a note in the
// editor pane (onOpen({ kind, id })), and add new things right into it. notesApi: useNotes() of the workspace.
export default function CollectionPane({ notesApi, onOpen }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const collections = subjectsFirst(useCollections());
    const tasks = useSelector(state => state.task.tasks);
    const focusTask = useSelector(selectFocusTask);
    const [lastId, setLastId] = useStored('focusCollection', null);
    const [picked, setPicked] = useState(null);
    const collection = collections.find(c => c.id === (picked ?? startCollection(collections, focusTask, lastId)));
    const failed = () => dispatch(showToast(t('collectionError'), 'error'));

    const pick = (value) => {
        const id = Number(value);
        setPicked(id);
        setLastId(id);
    };
    const focus = (task) => {
        clearCardNote();
        dispatch(setFocusTask(task));
    };

    if (!collection) {
        return (
            <div className={styles.paneEmpty}>
                <Icon name="collection" size={28} />
                <p>{t('workspaceNoCollections')}</p>
                <Link to="/collections" className={styles.textBtn}>{t('workspaceToCollections')}</Link>
            </div>
        );
    }

    const contents = collectionContents(collection, tasks, notesApi.notes ?? []);
    const taskRows = [...contents.planned, ...contents.tasks, ...contents.events];

    const taskRow = (task) => (
        <li key={task.id} className={list.row} data-task-color={taskColorAttr(task)}>
            {task.kind !== 'event' &&
                <input type="checkbox" className={list.check} checked={Boolean(task.done)}
                    aria-label={fill(t(task.done ? 'collectionUndone' : 'collectionDone'), { name: task.name })}
                    onChange={() => dispatch(updateTaskProps({ done: !task.done }, task)).catch(failed)} />}
            <button type="button" className={list.rowMain} onClick={() => onOpen({ kind: 'task', id: task.id })} data-done={task.done || undefined}>
                <span className={list.rowName}>{task.name}</span>
                {task.due && <span className={list.rowMeta}>{dueText(task.due, t)}{task.due_time ? ` · ${task.due_time}` : ''}</span>}
            </button>
            {task.kind !== 'event' && !task.done &&
                <button type="button" className={list.iconBtn} onClick={() => focus(task)} aria-pressed={focusTask?.id === task.id}
                    aria-label={fill(t('workspaceFocusTask'), { name: task.name })} title={t('workspaceFocus')}>
                    <Icon name="focus" size={15} />
                </button>}
        </li>
    );

    return (
        <div className={styles.paneBody}>
            <label className={styles.collectionPick}>
                <span className={styles.srOnly}>{t('workspaceCollection')}</span>
                <select value={String(collection.id)} onChange={e => pick(e.target.value)}>
                    {collections.map(c => <option key={c.id} value={String(c.id)}>{c.emoji ? `${c.emoji} ` : ''}{c.name}</option>)}
                </select>
                <Icon name="chevronDown" size={14} />
            </label>

            {contents.goals.length > 0 &&
                <section className={list.section} aria-label={t('collectionSectionGoals')}>
                    <ul className={list.rows}>
                        {contents.goals.map(goal =>
                            <li key={goal.id} className={list.row}>
                                <Link to={`/study/goals/${goal.id}`} className={list.rowMain} data-done={goal.done || undefined}>
                                    <span className={list.rowName}>{goal.name}</span>
                                    <span className={list.rowMeta}>{t(`studyKind_${goal.kind}`)} · {dueText(goal.due, t)}</span>
                                </Link>
                            </li>)}
                    </ul>
                </section>}

            <section className={list.section} aria-labelledby="pane-tasks">
                <h3 id="pane-tasks" className={list.sectionTitle}><Icon name="check" size={16} /> {t('collectionSectionTasks')}</h3>
                {taskRows.length === 0
                    ? <p className={styles.toolHint}>{t('workspaceNoTasks')}</p>
                    : <ul className={list.rows}>{taskRows.map(taskRow)}</ul>}
            </section>

            <section className={list.section} aria-labelledby="pane-notes">
                <h3 id="pane-notes" className={list.sectionTitle}><Icon name="note" size={16} /> {t('collectionSectionNotes')}</h3>
                {notesApi.notes === null
                    ? <Bone h="2.5rem" />
                    : contents.notes.length === 0
                        ? <p className={styles.toolHint}>{t('workspaceNoNotes')}</p>
                        : <ul className={list.rows}>
                            {contents.notes.map(note =>
                                <li key={note.id} className={list.row}>
                                    <button type="button" className={list.rowMain} onClick={() => onOpen({ kind: 'note', id: note.id })}>
                                        <span className={list.rowName}>{titleOf(note) || t('noteUntitled')}</span>
                                    </button>
                                </li>)}
                        </ul>}
            </section>

            <AddBar collection={collection} tasks={tasks} notes={notesApi.notes} create={notesApi.create} />
        </div>
    );
}
