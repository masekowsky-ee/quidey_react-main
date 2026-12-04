import styles from '../Calendar.module.css';
import { prioLevel, taskTimeText, prioClasses } from '../../features/calendar/calendar';
import { isOverdue, isPassedSession } from '../../features/helperFunction';
import { useTranslation } from '../../i18n/useTranslation';
import Icon from '../icons.jsx';
import { taskColorAttr } from '../../features/tasks/taskColors';
import GoalShape from '../study/GoalShape.jsx';

const PRIO_CLASS = prioClasses(styles);

// Shared with friends (mine, somebody joined) or from a friend
const isShared = (task) => Boolean(task.owner) || (task.sharedWith ?? []).some(share => share.status === 'accepted');

// One task inside a day of the month or week view: its start time (in the week view with the
// end and the location), name and a mark when it's shared. Clicking opens it, dragging moves it
// to another day (mouse or pen at once, a finger after holding it a moment). The day itself is the tab stop, so the chip is left out of
// the tab order unless asked for.
export default function TaskChip({ task, today, onOpen, startDrag, dragging, showDescription = false }) {
    const { t } = useTranslation();
    const event = task.kind === 'event';
    const classes = [
        styles.chip,
        event ? styles.chipEvent : PRIO_CLASS[prioLevel(task.prio)],
        task.done && styles.chipDone,
        isPassedSession(task, today) && styles.missed,
        isOverdue(task, today) && styles.chipOverdue,
        dragging && styles.chipDragging,
        task.projected && styles.chipProjected,
        // a lesson from the Untis timetable: quiet, a cancelled one struck through
        task.lesson && styles.chipLesson,
        task.lesson?.status === 'cancelled' && styles.chipCancelled,
        task.study && styles.chipHasShape,
    ].filter(Boolean).join(' ');
    const time = showDescription ? taskTimeText(task) : (task.due_time ?? '');
    const shared = isShared(task);

    return (
        <button
            type="button"
            className={classes}
            data-task-color={taskColorAttr(task)}
            tabIndex={-1}
            title={[taskTimeText(task), task.name, event && task.event_type?.name, task.location, task.repeat && t(`repeat_${task.repeat}`)].filter(Boolean).join(' · ')}
            onPointerDown={startDrag ? (e) => startDrag(e, task) : undefined}
            onClick={(e) => { e.stopPropagation(); onOpen(task); }}
        >
            {task.study && <span className={styles.chipShape} data-study-shape=""><GoalShape shape={task.study.goalShape} size={10} color={task.study.subjectColor} /></span>}
            <span className={styles.chipName}>
                {time && <span className={styles.chipTime}>{time}</span>}
                {task.repeat && <span className={styles.chipRepeat} role="img" aria-label={t(`repeat_${task.repeat}`)}>↻</span>}
                {task.name}
                {shared && <span className={styles.chipShared} title={t('sharedWithLabel')} role="img" aria-label={t('sharedWithLabel')}><Icon name="mTeam" size={12} /></span>}
            </span>
            {showDescription && event && task.event_type && <span className={styles.chipType}>{task.event_type.name}</span>}
            {showDescription && task.location && <span className={styles.chipMeta}>⌖ {task.location}</span>}
            {showDescription && task.description && <span className={styles.chipDesc}>{task.description}</span>}
        </button>
    );
}
