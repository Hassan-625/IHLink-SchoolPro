import {useSchoolClassScope} from '@/hooks/useSchoolClassScope';
import {SchoolSessionBar} from './SchoolSessionBar';
import {useSchoolSession} from '@/hooks/useSchoolSession';
import {isNativeApp} from '@/lib/nativeAuth';
import {schoolSections,studentSections,parentSections,teacherSections} from '@/pages/schoolpro/schoolShared';
import {useSchoolProPermissions} from '@/hooks/useSchoolProPermissions';
import {schoolRoleLabel} from '@/lib/schoolRoles';
import {permissionForSchoolPath} from '@/lib/schoolPermissions';
import {useSchoolProHouseMasterAccess} from '@/hooks/useSchoolProHouseMasterAccess';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, ChevronDown, LogOut, Settings, Bell, Search } from 'lucide-react';
import { Logo } from './Logo';
import { Avatar } from '@/components/ui/Stepper';
import { productThemes, type ProductKey } from '@/lib/designTokens';
import { useAuth } from '@/context/AuthContext';

export interface SidebarItem {
  label: string;
  href: string;
  icon: ReactNode;
  badge?: string | number;
}

export interface SidebarSection {
  title?: string;
  items: SidebarItem[];
}

interface DashboardLayoutProps {
  product: ProductKey;
  sections: SidebarSection[];
  children: ReactNode;
  userName: string;
  userRole: string;
  pageTitle: string;
  pageBreadcrumb?: { label: string; href?: string }[];
  rightActions?: ReactNode;
}

export function DashboardLayout({
  product,
  sections: providedSections,
  children,
  userName,
  userRole,
  pageTitle,
  pageBreadcrumb,
  rightActions,
}: DashboardLayoutProps) {
  const location = useLocation();
  const { signOut, profile } = useAuth();
  const sessionScope=useSchoolSession();
  // The platform Super Admin must be able to reach the Live Workspace school selector
  // before a school-specific working session exists. All other school pages remain gated.
  const showSuperAdminSchoolSelector=product==='schoolpro'&&profile?.role==='super_admin'&&['/schoolpro/proprietor-dashboard','/schoolpro/admin-dashboard'].includes(location.pathname);
  const houseRosterDoesNotRequireSession=product==='schoolpro'&&location.pathname==='/schoolpro/house-dashboard';
  const scopedChildren=product==='schoolpro'?(showSuperAdminSchoolSelector?children:<><SchoolSessionBar/>{sessionScope.session||houseRosterDoesNotRequireSession?children:<p role="status">Select the academic session above to open this page.</p>}</>):children;
  const permissions=useSchoolProPermissions();const classScope=useSchoolClassScope();const houseMasterAccess=useSchoolProHouseMasterAccess(product==='schoolpro');
  const role=permissions.role.toLowerCase();
  const displayedRole=product==='schoolpro'?schoolRoleLabel(permissions.role):userRole;
  const isPlatformSchoolProSuperAdmin=product==='schoolpro'&&profile?.role==='super_admin';
  const examOfficerSections=schoolSections.map(section=>({...section,items:section.items.map(item=>item.href==='/schoolpro/admin-dashboard'?{...item,label:'Exam Officer Dashboard',href:'/schoolpro/exam-officer-dashboard'}:item)}));
  const canonical=isPlatformSchoolProSuperAdmin?schoolSections:role==='student'?studentSections:role==='parent'?parentSections:['teacher','class_teacher'].includes(role)?teacherSections:role==='exam_officer'?examOfficerSections:schoolSections;
  const sections=product==='schoolpro'
    ? (isPlatformSchoolProSuperAdmin||role==='parent'?canonical:(permissions.loading||permissions.error?[]:canonical.map(section=>({...section,items:section.items.filter(item=>{
      if(isPlatformSchoolProSuperAdmin)return true;
      const teacherScopeAllowed=!['teacher','class_teacher'].includes(role)||!['/schoolpro/former-students','/schoolpro/broadsheet','/schoolpro/result-templates'].includes(item.href)||classScope.coordinatorClassIds.length>0;
      if(!teacherScopeAllowed)return false;
      if(item.href==='/schoolpro/house-dashboard')return houseMasterAccess.allowed;
      if(item.href==='/schoolpro/profile')return true;
      if(item.href==='/schoolpro/workspace-deletion')return role==='proprietor';
      if(item.href==='/schoolpro/reports')return permissions.hasRolePermission('reports');
      if(['/schoolpro/cbt','/schoolpro/question-bank'].includes(item.href))return permissions.hasRolePermission('cbt');
      if(item.href==='/schoolpro/settings')return permissions.hasRolePermission('branding');
      if(item.href==='/schoolpro/subscription')return ['proprietor','administrator','bursar','super_administrator'].includes(role);
      if(['/schoolpro/leave','/schoolpro/staff-discipline','/schoolpro/discipline'].includes(item.href))return role==='student'||role==='parent'?permissions.canPortal(permissionForSchoolPath(item.href)):permissions.can(permissionForSchoolPath(item.href));
      return permissions.can(permissionForSchoolPath(item.href));
    })})).filter(section=>section.items.length)))
    : providedSections;
  const theme = productThemes[product];
  const [collapsed, setCollapsed] = useState(false);
  const [toolsExpanded,setToolsExpanded]=useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setMobileOpen(false); setToolsExpanded(false); if(isNativeApp())window.scrollTo({top:0,behavior:'instant'}); }, [location.pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMobileOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [mobileOpen]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sidebarNavRef = useRef<HTMLElement | null>(null);
  const sidebarScrollStorageKey = `workspace-sidebar-scroll:${product}:${profile?.id || 'anonymous'}`;
  useEffect(() => {
    const nav = sidebarNavRef.current;
    if (!nav) return;
    try {
      const savedScrollTop = window.sessionStorage.getItem(sidebarScrollStorageKey);
      if (savedScrollTop !== null) nav.scrollTop = Number(savedScrollTop) || 0;
    } catch {
      // Sidebar navigation remains usable when browser storage is unavailable.
    }
  }, [location.pathname, sidebarScrollStorageKey]);
  const navigate = useNavigate();
  const accountDisplayName=product==='schoolpro'&&userName.includes('@students.ihlink.invalid')?[profile?.first_name,profile?.last_name].filter(Boolean).join(' ')||'Student':userName;
  const roleKey = String(profile?.role || '');
  const canSeeAdministration = profile?.status === 'active' && ['super_admin', 'platform_admin', 'content_admin', 'finance', 'support'].includes(roleKey);
  const visibleSections = sections.map(section => ({...section, items: section.items.filter(item => canSeeAdministration || !/(^|https?:\/\/[^/]+)\/admin(?:\/|$|[?#])/i.test(item.href))})).filter(section => section.items.length);
  const searchableItems = visibleSections.flatMap((section) => section.items).filter((item) => item.label.toLowerCase().includes(query.toLowerCase()));
  const handleSignOut = async () => { await signOut(); navigate('/schoolpro/login'); };

  const isActive = (href: string) => location.pathname === href;

  if(isNativeApp())return <main className="native-workspace"><div className="native-workspace-title flex min-w-0 items-center gap-3"><h1 className="min-w-0 flex-1 truncate">{pageTitle}</h1><div className="ml-auto flex shrink-0 items-center gap-2">{rightActions}<div className="relative shrink-0"><button type="button" aria-label="Open profile menu" aria-expanded={profileOpen} onClick={()=>setProfileOpen(value=>!value)} className="grid min-h-11 min-w-11 place-items-center rounded-full border border-border bg-white shadow-sm"><Avatar name={accountDisplayName} size="sm"/></button>{profileOpen&&<div className="absolute right-0 top-full z-50 mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-white p-2 text-left shadow-xl"><div className="border-b border-border px-3 py-2"><p className="truncate text-sm font-bold text-ink">{accountDisplayName}</p><p className="text-xs text-muted">{displayedRole}</p></div><Link to={product==='schoolpro'?'/schoolpro/profile':'/account/profile'} onClick={()=>setProfileOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-medium hover:bg-gray-50">My profile</Link><button type="button" onClick={handleSignOut} className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50">Sign out</button></div>}</div></div></div><button type="button" aria-expanded={mobileOpen} aria-controls="native-school-menu" className="app-action app-action-secondary mb-4 flex items-center gap-2" onClick={()=>setMobileOpen(value=>!value)}>{mobileOpen?<X className="h-5 w-5"/>:<Menu className="h-5 w-5"/>}School menu</button>{mobileOpen&&<section id="native-school-menu" className="mb-5 space-y-3" aria-label="School tools"><nav aria-label="School options" className="grid grid-cols-2 gap-3">{visibleSections.flatMap(section=>section.items).slice(0,toolsExpanded?undefined:6).map((item,index)=><Link reloadDocument key={item.href} aria-current={isActive(item.href)?'page':undefined} className="app-service min-w-0 break-words" to={item.href} onClick={()=>{setMobileOpen(false);window.scrollTo({top:0,behavior:'instant'});}}><span className={`school-tool-icon school-tool-tone-${index%5}`}>{item.icon}</span>{item.label}</Link>)}</nav>{visibleSections.flatMap(section=>section.items).length>6&&<button type="button" aria-expanded={toolsExpanded} className="app-action app-action-secondary w-full" onClick={()=>setToolsExpanded(value=>!value)}>{toolsExpanded?'Show fewer tools':'View all school tools'}</button>}</section>}{scopedChildren}</main>;

  return (
    <div className="min-h-screen bg-surface flex min-w-0">
      {/* Sidebar */}
      {mobileOpen && <button type="button" aria-label="Close navigation" className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setMobileOpen(false)} />}
      <aside id="workspace-navigation" aria-label="Workspace navigation" className={`${mobileOpen ? 'flex' : 'hidden'} ${collapsed ? 'md:w-16' : 'md:w-64'} fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shrink-0 min-w-0 overflow-hidden bg-white border-r border-border flex-col transition-all duration-200 md:flex md:sticky md:top-0 md:z-auto h-[100dvh]`}>
        <div className="h-16 flex items-center justify-between px-4 border-b border-border">
          <Logo product={product} size="sm" variant={collapsed ? 'icon' : 'full'} />
          <button type="button" aria-label="Close workspace navigation" onClick={() => setMobileOpen(false)} className="md:hidden min-h-11 min-w-11 grid place-items-center rounded-lg"><X className="w-5 h-5" /></button>
          {!collapsed && (
            <button aria-label="Collapse sidebar" onClick={() => setCollapsed(true)} className="hidden md:block text-muted hover:text-ink p-1">
              <ChevronDown className="w-4 h-4 rotate-90" />
            </button>
          )}
        </div>
        {collapsed && (
          <button aria-label="Expand sidebar" onClick={() => setCollapsed(false)} className="hidden md:block mx-auto mt-2 p-1 text-muted hover:text-ink">
            <ChevronDown className="w-4 h-4 -rotate-90" />
          </button>
        )}

        <nav ref={sidebarNavRef} onScroll={(event) => { try { window.sessionStorage.setItem(sidebarScrollStorageKey, String(event.currentTarget.scrollTop)); } catch { /* Ignore unavailable browser storage. */ } }} className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto py-4 px-2">
          {visibleSections.map((section, si) => (
            <div key={si} className="mb-4">
              {section.title && !collapsed && (
                <p className="text-2xs font-bold text-muted uppercase tracking-wide px-3 mb-1.5">{section.title}</p>
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => (
                  <Link
                    reloadDocument={product === 'schoolpro'}
                    key={item.href}
                    to={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex min-w-0 max-w-full items-center gap-3 overflow-hidden px-3 py-3 md:py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive(item.href)
                        ? `${theme.badgeBg} ${theme.textClass}`
                        : 'text-ink hover:bg-gray-50'
                    }`}
                    title={collapsed ? item.label : undefined}
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center [&>svg]:h-5 [&>svg]:w-5">{item.icon}</span>
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                    {!collapsed && item.badge && (
                      <span className={`px-1.5 py-0.5 text-2xs font-bold rounded-full ${theme.badgeBg} ${theme.textClass}`}>
                        {item.badge}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-border">
          <Link to={product==='schoolpro'?'/schoolpro/profile':'/account/profile'} className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors ${collapsed ? 'justify-center' : ''}`}>
            <Settings className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Settings</span>}
          </Link>
          <button onClick={handleSignOut} className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors ${collapsed ? 'justify-center' : ''}`}>
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main */}
      <div key={location.pathname} className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="min-h-16 md:h-16 bg-white border-b border-border flex flex-nowrap gap-2 items-center px-3 py-2 sm:px-6 sticky top-0 z-30">
          <div className="flex flex-1 min-w-0 items-center gap-2 sm:gap-4">
            <button type="button" aria-label="Open workspace navigation" aria-expanded={mobileOpen} aria-controls="workspace-navigation" onClick={() => { setCollapsed(false); setMobileOpen(v => !v); }} className="md:hidden min-h-11 min-w-11 rounded-lg grid place-items-center hover:bg-gray-100"><Menu className="w-5 h-5" /></button>
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2 text-xs text-muted overflow-hidden whitespace-nowrap">
                <Link to={`/${product === 'corporate' ? '' : product}`} className="hover:underline">{theme.name}</Link>
                {pageBreadcrumb?.map((crumb, i) => (
                  <span key={i} className="flex items-center gap-2">
                    <span>/</span>
                    {crumb.href ? <Link to={crumb.href} className="hover:underline">{crumb.label}</Link> : <span>{crumb.label}</span>}
                  </span>
                ))}
              </div>
              <h1 className="max-w-full truncate text-base sm:text-lg font-bold text-ink">{pageTitle}</h1>
            </div>
          </div>
          <div className="ml-auto flex shrink-0 flex-nowrap items-center justify-end gap-1 sm:gap-3">
            {rightActions}
            <div className="relative">
              <button aria-label="Search dashboard" onClick={() => { setSearchOpen((v) => !v); setProfileOpen(false); }} className="p-2 rounded-lg text-muted hover:bg-gray-100 transition-colors">
                <Search className="w-4 h-4" />
              </button>
              {searchOpen && <div className="absolute right-0 top-11 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-white p-3 shadow-xl">
                <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dashboard…" className="w-full rounded-lg border border-border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-royal-200" />
                <div className="mt-2 max-h-64 overflow-y-auto">
                  {searchableItems.slice(0, 8).map((item) => <Link reloadDocument={product === 'schoolpro'} key={item.href} to={item.href} onClick={() => setSearchOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-gray-50"><span className="flex h-5 w-5 shrink-0 items-center justify-center [&>svg]:h-5 [&>svg]:w-5">{item.icon}</span><span>{item.label}</span></Link>)}
                  {searchableItems.length === 0 && <p className="px-3 py-2 text-sm text-muted">No matching dashboard page.</p>}
                </div>
              </div>}
            </div>
            <Link aria-label="Notifications" to={product==='schoolpro'?'/schoolpro/notifications':location.pathname.startsWith('/admin') ? '/admin/notifications' : '/account/notifications'} className="p-2 rounded-lg text-muted hover:bg-gray-100 transition-colors relative">
              <Bell className="w-4 h-4" />

            </Link>
            <div className="relative ml-auto shrink-0">
              <button type="button" aria-label="Open profile menu" aria-expanded={profileOpen} onClick={() => { setProfileOpen((v) => !v); setSearchOpen(false); }} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2.5 border-l border-border pl-3">
                <Avatar name={accountDisplayName} size="sm" />
                <div className="hidden lg:block text-left">
                  <p className="text-sm font-bold text-ink leading-none">{accountDisplayName}</p>
                  <p className="text-xs text-muted mt-0.5">{displayedRole}</p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-muted" />
              </button>
              {profileOpen && <div className="absolute right-0 top-full z-50 mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-white p-2 shadow-xl">
                <Link to={product==='schoolpro'?'/schoolpro/profile':'/account/profile'} onClick={() => setProfileOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-medium hover:bg-gray-50">My profile</Link>
                {canSeeAdministration && <Link to="/admin/settings" onClick={() => setProfileOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-medium hover:bg-gray-50">Administration settings</Link>}
                <button onClick={handleSignOut} className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50">Sign out</button>
              </div>}
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 overflow-y-auto">
          <div key={location.pathname} className="max-w-[1280px] mx-auto animate-fade-in">
            {scopedChildren}
          </div>
        </main>
      </div>
    </div>
  );
}
