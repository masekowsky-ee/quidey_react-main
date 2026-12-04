import { NavLink } from 'react-router-dom';
import { useCollections } from '../../features/collections/collections';
import { groupColorAttr } from '../../features/tasks/taskColors';
import { createStoredValue } from '../../features/storedSetting';
import { useTranslation } from '../../i18n/useTranslation';
import Icon from '../icons.jsx';
import styles from './CollectionsDirectory.module.css';

const folded = createStoredValue('collectionDirFolded', { fallback: false, parse: (text) => text === 'on', encode: (on) => (on ? 'on' : 'off') });

// The collections as a directory down the left edge of the Fokusraum (tablets and up, AppShell.module.css gives it
// --sidebar-w): every collection one click away, folded to its emojis on demand.
export default function CollectionsDirectory() {
    const { t } = useTranslation();
    const collections = useCollections();
    const collapsed = folded.useValue();
    const toggleLabel = t(collapsed ? 'collectionDirOpen' : 'collectionDirFold');

    return (
        <nav className={styles.dir} data-part="collection-dir" data-collapsed={collapsed || undefined} aria-label={t('collections')}>
            <div className={styles.head}>
                {!collapsed && <NavLink to="/collections" end className={styles.title}>{t('collections')}</NavLink>}
                <button type="button" className={styles.toggle} onClick={() => folded.set(!collapsed)}
                    aria-expanded={!collapsed} aria-label={toggleLabel} title={toggleLabel}>
                    <Icon name="chevronDown" size={16} />
                </button>
            </div>
            <ul className={styles.list}>
                {collections.map(collection =>
                    <li key={collection.id}>
                        <NavLink to={`/collections/${collection.id}`} className={styles.item} data-task-color={groupColorAttr(collection)}
                            aria-label={collapsed ? collection.name : undefined} title={collapsed ? collection.name : undefined}>
                            <span className={styles.emoji} aria-hidden="true">{collection.emoji || '🗂️'}</span>
                            {!collapsed && <span className={styles.name}>{collection.name}</span>}
                        </NavLink>
                    </li>)}
            </ul>
            <NavLink to="/collections" end className={`${styles.item} ${styles.all}`}
                aria-label={collapsed ? t('collectionsBack') : undefined} title={collapsed ? t('collectionsBack') : undefined}>
                <Icon name="collection" size={16} />
                {!collapsed && <span className={styles.name}>{t('collectionsBack')}</span>}
            </NavLink>
        </nav>
    );
}
