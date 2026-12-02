import { useMemo, useState } from 'react';
import { Check, Eye, EyeOff, Menu, Pencil, RotateCcw } from 'lucide-react';
import { NavLink } from 'react-router-dom';

import { navLinks } from './nav-items';
import { SidebarTooltip } from './sidebar-tooltip';
import { useHiddenDashboards } from './use-hidden-dashboards';
import { useShellTheme } from '@/widgets/app-shell/shell-theme-context';

type Props = {
  collapsed: boolean;
  onToggleCollapse: () => void;
};

export function Sidebar({ collapsed, onToggleCollapse }: Props) {
  const isDark = useShellTheme();
  const [editMode, setEditMode] = useState(false);

  const validKeys = useMemo(() => navLinks.map((item) => item.path), []);
  const { isHidden, canHide, toggle, reset, hiddenCount } =
    useHiddenDashboards(validKeys);

  const displayedLinks = useMemo(
    () => (editMode ? navLinks : navLinks.filter((item) => !isHidden(item.path))),
    [editMode, isHidden]
  );

  const shell = isDark
    ? {
        aside: 'border-slate-800/80 bg-slate-900',
        headerBorder: 'border-slate-800/80',
        menuBtn: 'text-slate-300 hover:bg-slate-800 hover:text-white',
        title: 'text-white',
        subtitle: 'text-slate-500',
        navInactive: 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
        navActive: 'bg-blue-600 text-white shadow-md shadow-blue-900/30',
        eyeBtn: 'text-slate-400 hover:bg-slate-700/70 hover:text-white',
        eyeBtnActive: 'bg-blue-600/20 text-blue-400 hover:bg-blue-600/30',
        footerBtn: 'text-slate-300 hover:bg-slate-800 hover:text-white',
        footerMuted: 'text-slate-400 hover:bg-slate-800 hover:text-slate-200',
      }
    : {
        aside: 'border-slate-200 bg-white',
        headerBorder: 'border-slate-200',
        menuBtn: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        title: 'text-slate-900',
        subtitle: 'text-slate-500',
        navInactive: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
        navActive: 'bg-blue-600 text-white shadow-md shadow-blue-600/25',
        eyeBtn: 'text-slate-500 hover:bg-slate-200/80 hover:text-slate-900',
        eyeBtnActive: 'bg-blue-50 text-blue-600 hover:bg-blue-100',
        footerBtn: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
        footerMuted: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
      };

  return (
    <aside
      className={[
        'flex h-dvh shrink-0 flex-col border-r transition-[width] duration-200 ease-out',
        shell.aside,
        collapsed ? 'w-[4.5rem]' : 'w-[260px]',
      ].join(' ')}
    >
      <div
        className={[
          'flex shrink-0 border-b px-3',
          shell.headerBorder,
          collapsed ? 'flex-col items-center gap-2 py-3' : 'h-14 items-center gap-2',
        ].join(' ')}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          className={[
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors',
            shell.menuBtn,
          ].join(' ')}
          aria-label={collapsed ? 'Menyunu genişlət' : 'Menyunu yığ'}
        >
          <Menu className="h-5 w-5" />
        </button>
        {!collapsed && (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
              PM
            </span>
            <div className="min-w-0">
              <p className={`truncate text-sm font-semibold ${shell.title}`}>
                İdarəetmə Paneli
              </p>
              <p className={`truncate text-xs ${shell.subtitle}`}>İdarəetmə Sistemi</p>
            </div>
          </div>
        )}
        {collapsed && (
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
            PM
          </span>
        )}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto overflow-x-visible px-2 py-4">
        <ul className="space-y-1">
          {displayedLinks.map((item) => {
            const hidden = isHidden(item.path);
            const allowHide = canHide(item.path);
            const toggleLabel = hidden
              ? `${item.label} — göstər`
              : `${item.label} — gizlət`;

            if (editMode && collapsed) {
              return (
                <li key={item.path}>
                  <SidebarTooltip label={toggleLabel} collapsed={collapsed}>
                    <button
                      type="button"
                      disabled={!allowHide}
                      onClick={() => toggle(item.path)}
                      aria-label={toggleLabel}
                      className={[
                        'flex w-full items-center justify-center rounded-lg px-2 py-2.5 text-sm font-medium transition-colors',
                        hidden ? 'opacity-45' : '',
                        !allowHide ? 'cursor-not-allowed opacity-50' : '',
                        shell.navInactive,
                      ].join(' ')}
                    >
                      {hidden ? (
                        <EyeOff className="h-5 w-5 shrink-0" aria-hidden />
                      ) : (
                        <item.icon className="h-5 w-5 shrink-0 opacity-90" aria-hidden />
                      )}
                    </button>
                  </SidebarTooltip>
                </li>
              );
            }

            return (
              <li key={item.path} className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <SidebarTooltip label={item.label} collapsed={collapsed}>
                    <NavLink
                      to={item.path}
                      className={({ isActive }) =>
                        [
                          'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                          collapsed ? 'justify-center px-2' : '',
                          hidden ? 'opacity-45' : '',
                          isActive && !hidden ? shell.navActive : shell.navInactive,
                        ].join(' ')
                      }
                    >
                      <item.icon className="h-5 w-5 shrink-0 opacity-90" aria-hidden />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  </SidebarTooltip>
                </div>
                {editMode && !collapsed && (
                  <button
                    type="button"
                    disabled={!allowHide}
                    onClick={() => toggle(item.path)}
                    aria-label={toggleLabel}
                    title={
                      !allowHide
                        ? 'Ən azı bir bölmə görünən qalmalıdır'
                        : hidden
                          ? 'Göstər'
                          : 'Gizlət'
                    }
                    className={[
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                      !allowHide ? 'cursor-not-allowed opacity-40' : shell.eyeBtn,
                    ].join(' ')}
                  >
                    {hidden ? (
                      <EyeOff className="h-4 w-4" aria-hidden />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <div
        className={[
          'shrink-0 border-t px-2 py-2',
          shell.headerBorder,
          collapsed ? 'flex flex-col items-center gap-1' : 'flex items-center gap-1.5',
        ].join(' ')}
      >
        <SidebarTooltip
          label={editMode ? 'Bitdi' : 'Düzəliş et'}
          collapsed={collapsed}
        >
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            aria-pressed={editMode}
            aria-label={editMode ? 'Düzəlişi bitir' : 'Düzəliş et'}
            className={[
              'flex items-center gap-2 rounded-lg text-xs font-medium transition-colors',
              collapsed ? 'h-9 w-9 justify-center' : 'flex-1 px-2.5 py-2',
              editMode ? shell.eyeBtnActive : shell.footerBtn,
            ].join(' ')}
          >
            {editMode ? (
              <Check className="h-4 w-4 shrink-0" aria-hidden />
            ) : (
              <Pencil className="h-4 w-4 shrink-0" aria-hidden />
            )}
            {!collapsed && <span>{editMode ? 'Bitdi' : 'Düzəliş et'}</span>}
          </button>
        </SidebarTooltip>

        {editMode && hiddenCount > 0 && (
          <SidebarTooltip label="Hamısını göstər" collapsed={collapsed}>
            <button
              type="button"
              onClick={reset}
              aria-label="Hamısını göstər"
              title="Hamısını göstər"
              className={[
                'flex items-center gap-1.5 rounded-lg text-xs font-medium transition-colors',
                collapsed ? 'h-9 w-9 justify-center' : 'px-2.5 py-2',
                shell.footerMuted,
              ].join(' ')}
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {!collapsed && <span>Hamısını göstər</span>}
            </button>
          </SidebarTooltip>
        )}
      </div>
    </aside>
  );
}
