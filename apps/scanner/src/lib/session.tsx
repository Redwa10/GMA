import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { SELECTED_GYM_STORAGE_KEY } from "./constants";
import { supabase } from "./supabase";

export interface StaffGym {
  staffId: string;
  gymId: string;
  gymName: string;
  role: "owner" | "staff";
  fullName: string;
}

interface SessionContextValue {
  initializing: boolean;
  session: Session | null;
  gyms: StaffGym[];
  gymsLoading: boolean;
  gymsError: string | null;
  selectedGym: StaffGym | null;
  selectGym: (gymId: string) => Promise<void>;
  clearSelectedGym: () => Promise<void>;
  reloadGyms: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [initializing, setInitializing] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [gyms, setGyms] = useState<StaffGym[]>([]);
  const [gymsLoading, setGymsLoading] = useState(false);
  const [gymsError, setGymsError] = useState<string | null>(null);
  const [selectedGymId, setSelectedGymId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      supabase.auth.getSession(),
      AsyncStorage.getItem(SELECTED_GYM_STORAGE_KEY),
    ]).then(([{ data }, savedGymId]) => {
      if (!mounted) return;
      setSession(data.session);
      setSelectedGymId(savedGymId);
      setInitializing(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const reloadGyms = useCallback(async () => {
    if (!session) {
      setGyms([]);
      return;
    }
    setGymsLoading(true);
    setGymsError(null);
    const { data, error } = await supabase
      .from("gym_staff")
      .select("id, gym_id, role, full_name, gym:gyms!inner(id, name)")
      .eq("user_id", session.user.id)
      .eq("is_active", true);

    if (error) {
      setGymsError(error.message);
      setGymsLoading(false);
      return;
    }

    const next: StaffGym[] = (data ?? []).map((row) => {
      const rawGym = Array.isArray(row.gym) ? row.gym[0] : row.gym;
      return {
        staffId: row.id as string,
        gymId: row.gym_id as string,
        gymName: (rawGym?.name as string | undefined) ?? "Gym",
        role: row.role as "owner" | "staff",
        fullName: row.full_name as string,
      };
    });
    next.sort((a, b) => a.gymName.localeCompare(b.gymName));
    setGyms(next);
    setGymsLoading(false);
  }, [session]);

  useEffect(() => {
    void reloadGyms();
  }, [reloadGyms]);

  const selectGym = useCallback(async (gymId: string) => {
    await AsyncStorage.setItem(SELECTED_GYM_STORAGE_KEY, gymId);
    setSelectedGymId(gymId);
  }, []);

  const clearSelectedGym = useCallback(async () => {
    await AsyncStorage.removeItem(SELECTED_GYM_STORAGE_KEY);
    setSelectedGymId(null);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    await AsyncStorage.removeItem(SELECTED_GYM_STORAGE_KEY);
    setSelectedGymId(null);
    setGyms([]);
  }, []);

  const selectedGym = useMemo(() => {
    if (gyms.length === 1) {
      return gyms[0] ?? null;
    }
    return gyms.find((g) => g.gymId === selectedGymId) ?? null;
  }, [gyms, selectedGymId]);

  const value = useMemo<SessionContextValue>(
    () => ({
      initializing,
      session,
      gyms,
      gymsLoading,
      gymsError,
      selectedGym,
      selectGym,
      clearSelectedGym,
      reloadGyms,
      signOut,
    }),
    [
      initializing,
      session,
      gyms,
      gymsLoading,
      gymsError,
      selectedGym,
      selectGym,
      clearSelectedGym,
      reloadGyms,
      signOut,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside SessionProvider");
  }
  return ctx;
}
