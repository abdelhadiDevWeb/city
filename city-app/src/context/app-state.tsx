import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { AppNotification, Author, ChatMessage, NotificationKind, Paiement, Post, Resident } from '@/data/types';
import {
  api,
  ApiError,
  changePassword as apiChangePassword,
  clearSession,
  getAccessToken,
  login as apiLogin,
  logout as apiLogout,
  resumeSession,
  setSessionListeners,
  uploadPostImage,
  type ServerAccount,
} from '@/services/api';
import { registerForPushNotificationsAsync, removePushTokenFromBackend, syncPushTokenWithBackend } from '@/services/notifications';
import { getAppSocket, getSocketUrl, loadSavedServerUrl, setSocketToken } from '@/utils/socket';

type ProfileUpdate = { email: string; telephone: string };

export type Dues = { totalDu: number; totalPaye: number };

export type Incident = {
  id: string;
  titre: string;
  description: string;
  lieu: string;
  priorite: 'Haute' | 'Moyenne' | 'Basse';
  statut: 'Nouveau' | 'En cours' | 'Résolu' | 'Planifié';
  signaleLe: string;
  clotureLe: string | null;
  createdAt: string;
};

export type NewIncident = { titre: string; description?: string; lieu?: string; priorite?: Incident['priorite']; partiesCommunes?: boolean };

// 'loading' while the saved session is being restored at launch.
type AuthStatus = 'loading' | 'signedOut' | 'mustChangePassword' | 'signedIn';

type AppState = {
  authStatus: AuthStatus;
  signedIn: boolean;
  resident: Resident;
  dues: Dues;
  paiements: Paiement[];
  posts: Post[];
  messages: ChatMessage[];
  contacts: Author[];
  incidents: Incident[];
  notifications: AppNotification[];
  unreadCount: number;
  activeBanner: AppNotification | null;
  // True while a full refresh (pull-to-refresh) is running.
  refreshing: boolean;
  // Last network problem, shown as a discreet banner; cleared on the next success.
  offlineMessage: string | null;
  dismissBanner: () => void;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (update: ProfileUpdate) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  publishPost: (text: string, options?: { imageUrl?: string; event?: { titre: string; date: string; lieu: string; imageUrl?: string } }) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  toggleLike: (postId: string) => void;
  addComment: (postId: string, text: string) => Promise<void>;
  sendMessage: (text: string, channelId?: 'batiment' | 'residence' | 'direct', recipientId?: string) => void;
  loadConversation: (channel: 'batiment' | 'residence' | 'direct', withUser?: string) => Promise<void>;
  reportIncident: (input: NewIncident) => Promise<void>;
  markRead: (id: string) => void;
  markAllRead: () => void;
};

const AppStateContext = createContext<AppState | null>(null);

const READ_KEY = 'city.notifications.read';
const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const emptyResident: Resident = {
  id: '',
  prenom: '',
  nom: '',
  email: '',
  telephone: '',
  idAppartement: null,
  idBatiment: null,
  idResidence: null,
  createdAt: new Date().toISOString(),
};

function toResident(acc: ServerAccount): Resident {
  return {
    id: acc.id,
    prenom: acc.prenom ?? '',
    nom: acc.nom ?? '',
    email: acc.email,
    telephone: acc.telephone ?? '',
    idResidence: acc.idResidence ?? null,
    idBatiment: acc.idBatiment ?? null,
    idAppartement: acc.idAppartement ?? null,
    createdAt: acc.createdAt ?? new Date().toISOString(),
    logement: {
      residence: acc.residence?.nom ?? '',
      localisation: acc.residence?.localisation ?? '',
      batiment: acc.batiment?.nom ?? '',
      etage: acc.appartement?.etage ?? 0,
      appartement: acc.appartement?.nom ?? '',
    },
  };
}

type ServerCharge = {
  id: string;
  libelle: string;
  montant: number;
  statut: 'paye' | 'impaye';
  datePaiement: string | null;
  modePaiement: string | null;
  reference: string | null;
  createdAt: string;
};

function toPaiement(c: ServerCharge): Paiement {
  return {
    id: c.id,
    libelle: c.libelle,
    categorie: 'charges',
    montant: c.montant,
    date: c.datePaiement ?? c.createdAt,
    methode: c.modePaiement ?? (c.statut === 'paye' ? 'Espèces' : '—'),
    reference: c.reference ?? '—',
    statut: c.statut === 'paye' ? 'paye' : 'en_attente',
  };
}

type ServerAnnonce = { id: string; titre: string; contenu?: string; detail?: string; date?: string; createdAt?: string; epinglee?: boolean };

const SYNDIC: Author = { id: 'syndic', prenom: 'Syndic', nom: 'de la résidence', role: 'syndic', logement: 'Administration' };

function annonceToPost(a: ServerAnnonce): Post {
  return {
    id: `ann-${a.id}`,
    author: SYNDIC,
    kind: 'annonce',
    text: `${a.titre}\n\n${a.contenu ?? a.detail ?? ''}`.trim(),
    createdAt: a.createdAt ?? new Date().toISOString(),
    likes: 0,
    liked: false,
    comments: [],
  };
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : 'Une erreur est survenue.';
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [resident, setResident] = useState<Resident>(emptyResident);
  const [posts, setPosts] = useState<Post[]>([]);
  const [annoncePosts, setAnnoncePosts] = useState<Post[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [contacts, setContacts] = useState<Author[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [paiements, setPaiements] = useState<Paiement[]>([]);
  const [dues, setDues] = useState<Dues>({ totalDu: 0, totalPaye: 0 });
  const [activeBanner, setActiveBanner] = useState<AppNotification | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pushTokenRef = useRef<string | null>(null);
  const residentRef = useRef(resident);
  useEffect(() => {
    residentRef.current = resident;
  }, [resident]);

  const dismissBanner = useCallback(() => {
    setActiveBanner(null);
    if (bannerTimer.current) {
      clearTimeout(bannerTimer.current);
      bannerTimer.current = null;
    }
  }, []);

  const resetData = useCallback(() => {
    setResident(emptyResident);
    setPosts([]);
    setAnnoncePosts([]);
    setMessages([]);
    setContacts([]);
    setIncidents([]);
    setNotifications([]);
    setPaiements([]);
    setDues({ totalDu: 0, totalPaye: 0 });
  }, []);

  // ---- Data loading -------------------------------------------------------------------

  const loadAll = useCallback(async () => {
    const results = await Promise.allSettled([
      api<{ annonces: ServerAnnonce[]; alertes: ServerAnnonce[] }>('/annonces'),
      api<{ posts: Post[] }>('/posts'),
      api<{ totalDu: number; totalPaye: number; charges: ServerCharge[] }>('/me/charges'),
      api<{ incidents: Incident[] }>('/me/incidents'),
      api<{ contacts: Author[] }>('/chat/contacts'),
      api<{ messages: ChatMessage[] }>('/chat/messages?channel=batiment'),
    ]);
    const [annonces, feed, charges, mine, people, chat] = results;

    if (annonces.status === 'fulfilled') {
      const { annonces: list, alertes } = annonces.value;
      setAnnoncePosts(list.map(annonceToPost));
      setNotifications([
        ...alertes.map((a) => ({ id: `alert-${a.id}`, kind: 'alerte' as const, titre: a.titre, detail: a.detail ?? a.contenu ?? '', createdAt: a.createdAt ?? new Date().toISOString(), lu: false })),
        ...list.map((a) => ({ id: `notif-${a.id}`, kind: 'annonce' as const, titre: a.titre, detail: a.contenu ?? '', createdAt: a.createdAt ?? new Date().toISOString(), lu: false })),
      ].sort((x, y) => y.createdAt.localeCompare(x.createdAt)));
    }
    if (feed.status === 'fulfilled') setPosts(feed.value.posts);
    if (charges.status === 'fulfilled') {
      setPaiements(charges.value.charges.map(toPaiement));
      setDues({ totalDu: charges.value.totalDu, totalPaye: charges.value.totalPaye });
    }
    if (mine.status === 'fulfilled') setIncidents(mine.value.incidents);
    if (people.status === 'fulfilled') setContacts(people.value.contacts);
    if (chat.status === 'fulfilled') {
      setMessages((prev) => {
        const others = prev.filter((m) => m.channelId !== 'batiment');
        return [...others, ...chat.value.messages];
      });
    }

    const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    setOfflineMessage(failure && failure.reason instanceof ApiError && failure.reason.status === 0 ? failure.reason.message : null);
  }, []);

  const connectRealtime = useCallback(() => {
    const token = getAccessToken();
    setSocketToken(token);
    const socket = getAppSocket();
    if (!socket.connected) socket.connect();
  }, []);

  const startPush = useCallback(() => {
    void registerForPushNotificationsAsync().then((token) => {
      const access = getAccessToken();
      if (token && access) {
        pushTokenRef.current = token;
        void syncPushTokenWithBackend(getSocketUrl(), token, access);
      }
    });
  }, []);

  const enter = useCallback(
    async (account: ServerAccount) => {
      setResident(toResident(account));
      if (account.mustChangePassword) {
        setAuthStatus('mustChangePassword');
        return;
      }
      setAuthStatus('signedIn');
      connectRealtime();
      startPush();
      await loadAll();
    },
    [connectRealtime, loadAll, startPush],
  );

  // Launch: restore the saved server URL, the read markers and the saved session.
  useEffect(() => {
    let active = true;
    setSessionListeners({
      onLost: () => {
        resetData();
        setAuthStatus('signedOut');
      },
      // The socket always follows the current access token (refreshes included).
      onAccessToken: (token) => setSocketToken(token),
    });
    (async () => {
      await loadSavedServerUrl().catch(() => {});
      try {
        const saved = await AsyncStorage.getItem(READ_KEY);
        if (saved && active) setReadIds(new Set(JSON.parse(saved) as string[]));
      } catch {
        // No read markers yet.
      }
      const account = await resumeSession().catch(() => null);
      if (!active) return;
      if (account) await enter(account);
      else setAuthStatus('signedOut');
    })();
    return () => {
      active = false;
    };
  }, [enter, resetData]);

  // ---- Real-time events ---------------------------------------------------------------

  useEffect(() => {
    const socket = getAppSocket();

    const onNotification = (data: { id?: string; titre: string; detail?: string; contenu?: string; isAlerte?: boolean; kind?: NotificationKind }) => {
      const id = data.id ? `rt-${data.id}-${Date.now()}` : newId('notif');
      const notif: AppNotification = {
        id,
        kind: data.kind || (data.isAlerte ? 'alerte' : 'annonce'),
        titre: data.titre,
        detail: data.detail || data.contenu || '',
        lu: false,
        createdAt: new Date().toISOString(),
      };
      setNotifications((prev) => [notif, ...prev]);
      if (notif.kind === 'annonce' || notif.kind === 'alerte') {
        setAnnoncePosts((prev) => [annonceToPost({ id: data.id ?? id, titre: data.titre, contenu: notif.detail, createdAt: notif.createdAt }), ...prev.filter((p) => p.id !== `ann-${data.id}`)]);
      }
      setActiveBanner(notif);
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
      bannerTimer.current = setTimeout(() => setActiveBanner(null), 7000);
    };

    // Server copy of a message: replaces the optimistic one sent from this device.
    const onChatMessage = (msg: ChatMessage & { clientId?: string }) => {
      if (!msg?.id) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const withoutPending = msg.clientId ? prev.filter((m) => m.id !== msg.clientId) : prev;
        return [...withoutPending, msg];
      });
    };

    const onPostCreated = (post: Post) => {
      setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
    };
    const onPostDeleted = ({ id }: { id: string }) => setPosts((prev) => prev.filter((p) => p.id !== id));
    const onPostUpdated = (u: { id: string; likes?: number }) => {
      if (u.likes === undefined) return;
      setPosts((prev) => prev.map((p) => (p.id === u.id ? { ...p, likes: u.likes! } : p)));
    };

    socket.on('new_notification', onNotification);
    socket.on('new_chat_message', onChatMessage);
    socket.on('post_created', onPostCreated);
    socket.on('post_deleted', onPostDeleted);
    socket.on('post_updated', onPostUpdated);
    return () => {
      socket.off('new_notification', onNotification);
      socket.off('new_chat_message', onChatMessage);
      socket.off('post_created', onPostCreated);
      socket.off('post_deleted', onPostDeleted);
      socket.off('post_updated', onPostUpdated);
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    };
  }, []);

  // ---- Read markers (kept on the device) ----------------------------------------------

  const persistRead = useCallback((ids: Set<string>) => {
    void AsyncStorage.setItem(READ_KEY, JSON.stringify([...ids].slice(-500))).catch(() => {});
  }, []);

  const markRead = useCallback(
    (id: string) => {
      setReadIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev).add(id);
        persistRead(next);
        return next;
      });
    },
    [persistRead],
  );

  const markAllRead = useCallback(() => {
    setReadIds((prev) => {
      const next = new Set(prev);
      notifications.forEach((n) => next.add(n.id));
      persistRead(next);
      return next;
    });
  }, [notifications, persistRead]);

  const notificationsWithRead = useMemo(() => notifications.map((n) => ({ ...n, lu: readIds.has(n.id) })), [notifications, readIds]);

  // Syndic announcements first (pinned order from the server), then the residents' feed, newest first.
  const feed = useMemo(
    () => [...annoncePosts, ...posts].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [annoncePosts, posts],
  );

  // ---- Actions ------------------------------------------------------------------------

  const value: AppState = {
    authStatus,
    signedIn: authStatus === 'signedIn',
    resident,
    dues,
    paiements,
    posts: feed,
    messages,
    contacts,
    incidents,
    notifications: notificationsWithRead,
    unreadCount: notificationsWithRead.filter((n) => !n.lu).length,
    activeBanner,
    refreshing,
    offlineMessage,
    dismissBanner,

    async refresh() {
      setRefreshing(true);
      try {
        await loadAll();
      } finally {
        setRefreshing(false);
      }
    },

    async signIn(email, password) {
      const account = await apiLogin(email, password);
      await enter(account);
    },

    async signOut() {
      if (pushTokenRef.current && getAccessToken()) {
        await removePushTokenFromBackend(getSocketUrl(), pushTokenRef.current, getAccessToken()!).catch(() => {});
        pushTokenRef.current = null;
      }
      await apiLogout();
      setSocketToken(null);
      getAppSocket().disconnect();
      resetData();
      setAuthStatus('signedOut');
    },

    async updateProfile(update) {
      const { account } = await api<{ account: ServerAccount }>('/me', { method: 'PUT', body: { email: update.email.trim().toLowerCase(), telephone: update.telephone.trim() } });
      setResident(toResident(account));
    },

    async changePassword(current, next) {
      const account = await apiChangePassword(current, next);
      // First-login change: now the app can open.
      if (authStatus === 'mustChangePassword') await enter({ ...account, mustChangePassword: false });
      else setResident(toResident(account));
    },

    async publishPost(text, options) {
      // Photos picked on the device are uploaded first; the post then references them.
      const upload = async (uri?: string) => (uri ? (uri.startsWith('https://') ? uri : await uploadPostImage(uri)) : undefined);
      const imageUrl = await upload(options?.imageUrl);
      const event = options?.event ? { ...options.event, imageUrl: await upload(options.event.imageUrl) } : undefined;
      const { post } = await api<{ post: Post }>('/posts', { method: 'POST', body: { text, imageUrl, event } });
      setPosts((prev) => [post, ...prev.filter((p) => p.id !== post.id)]);
    },

    async deletePost(postId) {
      await api(`/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    },

    toggleLike(postId) {
      // Optimistic, rolled back if the server refuses.
      const flip = (list: Post[]) => list.map((p) => (p.id === postId ? { ...p, liked: !p.liked, likes: p.likes + (p.liked ? -1 : 1) } : p));
      setPosts(flip);
      api<{ liked: boolean; likes: number }>(`/posts/${encodeURIComponent(postId)}/like`, { method: 'POST' })
        .then((r) => setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, liked: r.liked, likes: r.likes } : p))))
        .catch(() => setPosts(flip));
    },

    async addComment(postId, text) {
      const { comment } = await api<{ comment: Post['comments'][number] }>(`/posts/${encodeURIComponent(postId)}/comments`, { method: 'POST', body: { text } });
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, comments: [...p.comments, comment] } : p)));
    },

    sendMessage(text, channelId = 'batiment', recipientId) {
      const me = residentRef.current;
      const clientId = newId('pending');
      const channel = recipientId ? 'direct' : channelId;
      const optimistic: ChatMessage = {
        id: clientId,
        author: { id: me.id, prenom: me.prenom, nom: me.nom, role: 'resident', logement: me.logement ? `${me.logement.batiment} · Appt ${me.logement.appartement}` : undefined },
        text,
        channelId: channel,
        recipientId,
        batimentId: me.idBatiment ?? undefined,
        createdAt: new Date().toISOString(),
        pending: true,
      };
      setMessages((list) => [...list, optimistic]);
      getAppSocket()
        .timeout(10000)
        .emit('send_message', { channelId: channel, recipientId, text, clientId }, (err: Error | null, res?: { ok: boolean; message?: string }) => {
          if (err || !res?.ok) {
            setMessages((list) => list.map((m) => (m.id === clientId ? { ...m, pending: false, failed: res?.message ?? 'Non envoyé' } : m)));
          }
        });
    },

    async loadConversation(channel, withUser) {
      const q = channel === 'direct' && withUser ? `channel=direct&with=${encodeURIComponent(withUser)}` : `channel=${channel}`;
      const { messages: history } = await api<{ messages: ChatMessage[] }>(`/chat/messages?${q}`);
      setMessages((prev) => {
        const ids = new Set(history.map((m) => m.id));
        return [...prev.filter((m) => !ids.has(m.id)), ...history].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      });
    },

    async reportIncident(input) {
      const { incident } = await api<{ incident: Incident }>('/me/incidents', { method: 'POST', body: input });
      setIncidents((prev) => [incident, ...prev]);
    },

    markRead,
    markAllRead,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppState {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside <AppStateProvider>');
  return ctx;
}

export { describe as describeError, clearSession };
