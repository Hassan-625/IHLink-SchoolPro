import {androidVault,NativeVault,vaultReady} from '@/lib/nativeVault';
import {customerAuthError} from '@/lib/customerAuthError';
import {isNativeApp,nativeAuthRedirect,publicAppOrigin,nativeOAuthEnabled} from '@/lib/nativeAuth';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export type UserRole =
  "super_admin" | "platform_admin" | "support" | "finance" | "customer";

export interface UserProfile {
  id: string;
  email: string;
  first_name: string | null;
  middle_name?: string | null;
  last_name: string | null;
  phone?: string | null;
  sex?: "male" | "female" | "prefer_not_to_say" | null;
  newsletter_opt_in?: boolean;
  role: UserRole;
  status: "active" | "suspended" | "invited";
  created_at?: string;
}
export type ProductKey = "corporate" | "datasub" | "schoolpro" | "consult" | "host" | "engineering" | "business_centre" | "print" | "fabrication" | "compute" | "academy" | "digital_business";
export interface AdminProductAccess { product: ProductKey; can_view: boolean; can_edit: boolean; can_approve: boolean; can_delete: boolean; can_manage: boolean; can_use_website_builder: boolean; can_use_command_center: boolean; }
export interface CustomerServiceAccess { product: ProductKey; status: "active" | "pending" | "suspended"; plan_name: string | null; }

interface SignUpInput {
  email: string;
  password: string;
  firstName: string;
  middleName: string;
  lastName: string;
  phone: string;
  sex: string;
  newsletterOptIn: boolean;
  service: string;
}

interface AuthValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  adminAccess: AdminProductAccess[];
  serviceAccess: CustomerServiceAccess[];
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (input: SignUpInput) => Promise<{ error: string | null; needsVerification: boolean; existingAccount: boolean }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<string | null>;
}

const AuthContext = createContext<AuthValue | undefined>(undefined);
const REMEMBER_KEY = "ih_remember_device";
const AUTH_SNAPSHOT_TTL = 5 * 60 * 1000;
if (typeof window !== "undefined") {
  window.addEventListener("ihlink:account-change", () => {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if (key?.startsWith("ihlink.schoolpro.auth-snapshot:")) sessionStorage.removeItem(key);
      }
    } catch { /* Account state still clears in memory if storage is unavailable. */ }
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  // Keep the latest auth identity available to Supabase callbacks without relying
  // on the intentionally empty-dependency subscription effect's stale closure.
  const sessionRef = useRef<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminAccess, setAdminAccess] = useState<AdminProductAccess[]>([]);
  const [serviceAccess, setServiceAccess] = useState<CustomerServiceAccess[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;
    // Ignore stale auth callbacks and profile queries when accounts change quickly.
    let authEventVersion = 0;
    let profileRequestVersion = 0;

    const loadProfile = async (current: Session | null, forceRefresh = false) => {
      const requestVersion = ++profileRequestVersion;
      sessionRef.current = current;
      setSession(current);
      if (!current?.user) {
        setProfile(null);
        setAdminAccess([]);
        setServiceAccess([]);
        setLoading(false);
        return;
      }
      const snapshotKey = "ihlink.schoolpro.auth-snapshot:" + current.user.id;
      // Rehydrate this browser tab's last verified snapshot immediately after a
      // document navigation. It is a UX cache only; fresh server data replaces it.
      try {
        const raw = sessionStorage.getItem(snapshotKey);
        if (raw) {
          const snapshot = JSON.parse(raw) as { profile: UserProfile | null; adminAccess: AdminProductAccess[]; serviceAccess: CustomerServiceAccess[]; savedAt: number };
          if (Date.now() - snapshot.savedAt < AUTH_SNAPSHOT_TTL) {
            setProfile(snapshot.profile);
            setAdminAccess(snapshot.adminAccess || []);
            setServiceAccess(snapshot.serviceAccess || []);
            setLoading(false);
            if (!forceRefresh) return;
          }
        }
      } catch { /* Continue with authoritative server lookup if storage is unavailable. */ }
      const [{ data }, { data: accessRows }, { data: serviceRows }] = await Promise.all([
        client.from("profiles").select("*").eq("id", current.user.id).maybeSingle(),
        client.from("admin_product_access").select("product,can_view,can_edit,can_approve,can_delete,can_manage,can_use_website_builder,can_use_command_center").eq("user_id", current.user.id),
        client.from("customer_service_access").select("product,status,plan_name").eq("user_id", current.user.id),
      ]);
      if (active && requestVersion === profileRequestVersion) {
        const nextProfile = (data as UserProfile | null) || null;
        const nextAdminAccess = (accessRows || []) as AdminProductAccess[];
        const nextServiceAccess = (serviceRows || []) as CustomerServiceAccess[];
        setProfile(nextProfile);
        setAdminAccess(nextAdminAccess);
        setServiceAccess(nextServiceAccess);
        setLoading(false);
        try {
          sessionStorage.setItem(snapshotKey, JSON.stringify({ profile: nextProfile, adminAccess: nextAdminAccess, serviceAccess: nextServiceAccess, savedAt: Date.now() }));
        } catch { /* Storage is optional; the live session remains authoritative. */ }
      }
    };

    const { data: listener } = client.auth.onAuthStateChange(
      (event, nextSession) => {
        window.dispatchEvent(new CustomEvent("ihlink:auth-diagnostic", { detail: { name: `auth:${event}:${nextSession?.user ? "session" : "no-session"}` } }));
        // Token rotation is not a new sign-in. Keep the access token current,
        // but preserve the existing User object identity. Many module effects
        // depend on user; replacing it during a routine token refresh can
        // restart data loading and discard unfinished in-memory work.
        if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && nextSession?.user) {
          const current = sessionRef.current;
          const sameAccount = current?.user?.id === nextSession.user.id;
          if (event === "SIGNED_IN" && sameAccount) {
            // Supabase can emit SIGNED_IN again when a browser tab becomes active
            // after another tab synchronises auth state. It is not a new login:
            // preserve profile/access state and avoid restarting workspace effects.
            const stableSession = { ...nextSession, user: current?.user ?? nextSession.user };
            sessionRef.current = stableSession;
            setSession(stableSession);
            return;
          }
          if (event === "TOKEN_REFRESHED") {
            const refreshedSession = sameAccount
              ? { ...nextSession, user: current?.user ?? nextSession.user }
              : nextSession;
            sessionRef.current = refreshedSession;
            setSession(refreshedSession);
            return;
          }
        }
        sessionRef.current = nextSession;
        setSession(nextSession);
        if (!nextSession?.user) {
          authEventVersion++;
          profileRequestVersion++;
          setProfile(null);
          setAdminAccess([]);
          setServiceAccess([]);
          setLoading(false);
          window.dispatchEvent(new Event("ihlink:account-change"));
          return;
        }
        if (event === "TOKEN_REFRESHED") return;
        // Initial session, actual sign-in, and explicit account/profile changes
        // are the points where account access data should be resolved.
        if (event !== "INITIAL_SESSION" && event !== "SIGNED_IN" && event !== "USER_UPDATED" && event !== "PASSWORD_RECOVERY") return;
        const eventVersion = ++authEventVersion;
        // Invalidate any already-running profile/access query immediately. Waiting until
        // the scheduled load starts leaves a window where the previous account can commit.
        profileRequestVersion++;
        // Do not pair the new session with the previous account's profile or grants while
        // the replacement access snapshot is loading.
        setProfile(null);
        setAdminAccess([]);
        setServiceAccess([]);
        setLoading(true);
        window.setTimeout(() => {
          if (active && eventVersion === authEventVersion) void loadProfile(nextSession, event !== "INITIAL_SESSION");
        }, 0);
      },
    );
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !session?.user || !profile) return;
    const client = supabase;
    const timeoutMs = 10 * 60 * 1000;
    const expire=()=>{if(androidVault&&profile.role==='customer')void NativeVault.status().then(status=>{if(status.enabled)window.dispatchEvent(new Event('ihlink:lock-app'));else void client.auth.signOut({scope:'local'});});else void client.auth.signOut({scope:'local'});};
    const activityKey='ihlink.native.activity.'+session.user.id;
    const isAdministrator=profile.role!=='customer';
    const remembered=Number(sessionStorage.getItem(activityKey)||0);
    const delay=androidVault&&isAdministrator&&remembered?Math.max(0,timeoutMs-(Date.now()-remembered)):timeoutMs;
    if(androidVault&&!remembered)sessionStorage.setItem(activityKey,String(Date.now()));
    let timer = window.setTimeout(expire,delay);
    const reset = () => {
      window.clearTimeout(timer);
      if(androidVault)sessionStorage.setItem(activityKey,String(Date.now()));
      timer = window.setTimeout(expire,timeoutMs);
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"];
    events.forEach((event) => window.addEventListener(event, reset, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, reset));
    };
  }, [profile, session?.user?.id]);

  const value = useMemo<AuthValue>(
    () => ({
      user: session?.user ?? null,
      session,
      profile,
      adminAccess,
      serviceAccess,
      loading,
      configured: isSupabaseConfigured,
      async signIn(email, password) {
        if (!supabase)
          return "Sign-in is temporarily unavailable. Please try again shortly.";
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        return error ? customerAuthError(error) : null;
      },
      async signUp({ email, password, firstName, middleName, lastName, phone, sex, newsletterOptIn, service }) {
        if (![firstName, middleName, lastName].every(name => name.trim())) return { error: "Enter your first name, middle name and surname.", needsVerification: false, existingAccount: false };
        if (!supabase)
          return { error: "Sign-in is temporarily unavailable. Please try again shortly.", needsVerification: false, existingAccount: false };
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: isNativeApp()&&nativeOAuthEnabled?nativeAuthRedirect:`${isNativeApp()?publicAppOrigin:window.location.origin}/verify-email?verified=1`,
            data: {
              first_name: firstName,
              middle_name: middleName,
              last_name: lastName,
              phone,
              sex,
              newsletter_opt_in: newsletterOptIn,
              requested_service: service,
            },
          },
        });
        if (error) return { error: customerAuthError(error), needsVerification: false, existingAccount: false };
        const identities = data.user?.identities;
        const existingAccount = Array.isArray(identities) && identities.length === 0;
        return { error: null, needsVerification: !data.session && !existingAccount, existingAccount };
      },
      async signOut() {
        if (supabase) {
          await supabase.auth.signOut({ scope: "local" });
          if(androidVault)vaultReady();
          sessionRef.current = null;
          setSession(null);
          window.dispatchEvent(new Event("ihlink:account-change"));
          setProfile(null);
          setAdminAccess([]);
          setServiceAccess([]);
          sessionStorage.removeItem("ih_auth_next");
          localStorage.removeItem(REMEMBER_KEY);
        }
      },
      async resetPassword(email) {
        if (!supabase)
          return "Password recovery is temporarily unavailable. Please try again shortly.";
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: isNativeApp()&&nativeOAuthEnabled?nativeAuthRedirect+'?flow=recovery':`${isNativeApp()?publicAppOrigin:window.location.origin}/auth/update-password`,
        });
        return error ? customerAuthError(error) : null;
      },
    }),
    [adminAccess, serviceAccess, loading, profile, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
