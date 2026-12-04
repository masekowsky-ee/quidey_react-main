import { toInputDate } from '../helperFunction';

// The next planned study session: today's first, else the next upcoming one; one that is overdue
// only when nothing lies ahead. Tasks carry their subject, goal and exam date (`study`), so no
// extra request is needed. Sessions of an ended or inactive goal can't be started, so they are skipped.
export function nextStudyTask(tasks, today = toInputDate(new Date())) {
    const key = (task) => `${task.due ?? '9999-12-31'} ${task.due_time ?? '00:00'}`;
    const open = tasks.filter(task => task.goal_part_id != null && task.study && !task.done
        && task.study.goalActive !== false && !(task.study.goalDue && task.study.goalDue < today)).sort((a, b) => key(a).localeCompare(key(b)));
    return open.find(task => (task.due ?? '9999-12-31') >= today) ?? open[0] ?? null;
}
