import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState as DeviceState } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { AppNotification, Author, ChatMessage, NotificationKind, Paiement, Post, Resident } from '@/data/types';
import {
  api,
  ApiError,
  changePassword as apiChangePassword,
  clearSession,
  getAccessToken,
  refreshSession,
  login as apiLogin,
  logout as apiLogout,
  resumeSession,
  setSessionListeners,
  uploadPostImage,
  type ServerAccount,
} from '@/services/api';
import { registerForPushNotificationsAsync, removePushTokenFromBackend, syncPushTokenWithBackend } from '@/services/notifications';
import { isArabic, t } from '@/i18n';
import { formatDZD } from '@/utils/format';
import { getAppSocket, getSocketUrl, loadSavedServerUrl, setSocketToken } from '@/utils/socket';

type ProfileUpdate = { email: string; telephone: string; motDePasse?: string };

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
  photoUrl?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type NewIncident = { titre: string; description?: string; lieu?: string; priorite?: Incident['priorite']; partiesCommunes?: boolean; photoUri?: string };

// 'loading' while the saved session is being restored at launch, 'unreachable' when the server
// did not answer (retried automatically; the resident stays signed in).
type AuthStatus = 'loading' | 'unreachable' | 'signedOut' | 'mustChangePassword' | 'signedIn';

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
  // The syndic shares the accounts of the residence.
  comptesVisibles: boolean;
  unreadCount: number;
  activeBanner: AppNotification | null;
  // True while a full refresh (pull-to-refresh) is running.
  refreshing: boolean;
  /** False until the first answer of the server: an empty list is not "no posts" yet. */
  loaded: boolean;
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
  periode: string | null;
  libelle: string;
  montant: number;
  statut: 'paye' | 'impaye';
  datePaiement: string | null;
  modePaiement: string | null;
  reference: string | null;
  createdAt: string;
  rappelLe?: string | null;
};

type ServerCharges = { totalDu: number; totalPaye: number; charges: ServerCharge[] };

function toPaiement(c: ServerCharge): Paiement {
  return {
    id: c.id,
    libelle: c.libelle,
    categorie: 'charges',
    montant: c.montant,
    date: c.datePaiement ?? c.createdAt,
    mois: c.periode ?? c.createdAt.slice(0, 7),
    methode: c.modePaiement ?? '—',
    reference: c.reference ?? '—',
    statut: c.statut === 'paye' ? 'paye' : 'en_attente',
    rappelLe: c.rappelLe,
  };
}

// Notices about the resident's money, rebuilt from their charges: they survive a restart and include
// what happened while the app was closed. Same ids as the server's live notices (chargeNotices.service).
function chargeNotices(paiements: Paiement[], since: number): AppNotification[] {
  const notices = new Map<string, AppNotification & { total: number; libelles: string[] }>();
  for (const p of paiements) {
    const at = new Date(p.date).getTime();
    if (at < since) continue;
    const paid = p.statut === 'paye';
    // Several months settled at once are one payment.
    const id = paid ? `paid-${p.reference}-${at}` : `due-${p.id}`;
    const n = notices.get(id) ?? { id, kind: 'paiement' as const, titre: paid ? t('Paiement enregistré') : t(p.libelle), detail: '', createdAt: p.date, lu: false, total: 0, libelles: [] };
    n.total += p.montant;
    n.libelles.unshift(t(p.libelle));
    n.detail = paid ? t('{0} reçus : {1}', formatDZD(n.total), n.libelles.join(', ')) : t('{0} à payer.', formatDZD(n.total));
    notices.set(id, n);
  }
  // One reminder covers every bill that was late that day, and disappears once all is paid.
  const impayes = paiements.filter((p) => p.statut === 'en_attente');
  const totalDu = formatDZD(impayes.reduce((sum, p) => sum + p.montant, 0));
  const rappels = [...new Set(impayes.flatMap((p) => (p.rappelLe ? [p.rappelLe] : [])))]
    .filter((le) => new Date(le).getTime() >= since)
    .map((le) => ({
      id: `rappel-${new Date(le).getTime()}`,
      kind: 'paiement' as const,
      titre: t('Rappel : charges à payer'),
      detail: t('Il reste {0} à payer. Si vous venez de payer, ignorez ce message.', totalDu),
      createdAt: le,
      lu: false,
    }));
  const autres = [...notices.values()].map(({ id, kind, titre, detail, createdAt, lu }) => ({ id, kind, titre, detail, createdAt, lu }));
  return [...rappels, ...autres];
}

const STATUT_NOTICE: Record<Exclude<Incident['statut'], 'Nouveau'>, string> = {
  Planifié: 'Votre signalement est planifié.',
  'En cours': 'Votre signalement est en cours de traitement.',
  Résolu: 'Votre signalement est résolu.',
};

// Progress of the resident's reports, rebuilt the same way: one notice per report, with its latest status.
function incidentNotices(incidents: Incident[], since: number): AppNotification[] {
  return incidents.flatMap((i) => {
    const createdAt = i.updatedAt ?? i.createdAt;
    if (i.statut === 'Nouveau' || new Date(createdAt).getTime() < since) return [];
    return [{ id: `inc-${i.id}-${i.statut}`, kind: 'maintenance' as const, titre: t('🔧 Votre signalement « {0} »', i.titre), detail: t(STATUT_NOTICE[i.statut]), createdAt, lu: false }];
  });
}

type ServerAnnonce = { id: string; titre: string; contenu?: string; detail?: string; date?: string; createdAt?: string; epinglee?: boolean };

const syndic = (): Author => ({
  id: 'syndic',
  prenom: isArabic() ? 'مسيّر' : 'Syndic',
  nom: isArabic() ? 'الإقامة' : 'de la résidence',
  role: 'syndic',
  logement: 'Administration',
});

function annonceToPost(a: ServerAnnonce): Post {
  return {
    id: `ann-${a.id}`,
    author: syndic(),
    kind: 'annonce',
    text: `${a.titre}\n\n${a.contenu ?? a.detail ?? ''}`.trim(),
    createdAt: a.createdAt ?? new Date().toISOString(),
    likes: 0,
    liked: false,
    comments: [],
  };
}

function describe(err: unknown): string {
  return t(err instanceof Error ? err.message : 'Une erreur est survenue.');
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
  const [comptesVisibles, setComptesVisibles] = useState(false);
  const [activeBanner, setActiveBanner] = useState<AppNotification | null>(null);
  const [noticesSince] = useState(() => Date.now() - 30 * 86_400_000);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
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
    setComptesVisibles(false);
    setDues({ totalDu: 0, totalPaye: 0 });
    setLoaded(false);
  }, []);

  // ---- Data loading -------------------------------------------------------------------

  const applyCharges = useCallback((c: ServerCharges) => {
    setPaiements(c.charges.map(toPaiement));
    setDues({ totalDu: c.totalDu, totalPaye: c.totalPaye });
  }, []);

  const loadAll = useCallback(async () => {
    const results = await Promise.allSettled([
      api<{ annonces: ServerAnnonce[]; alertes: ServerAnnonce[] }>('/annonces'),
      api<{ posts: Post[] }>('/posts'),
      api<ServerCharges>('/me/charges'),
      api<{ incidents: Incident[] }>('/me/incidents'),
      api<{ contacts: Author[] }>('/chat/contacts'),
      api<{ messages: ChatMessage[] }>('/chat/messages?channel=batiment'),
      api<{ visible: boolean }>('/me/comptes'),
    ]);
    const [annonces, feed, charges, mine, people, chat, comptes] = results;
    setLoaded(true);

    if (annonces.status === 'fulfilled') {
      const { annonces: list, alertes } = annonces.value;
      setAnnoncePosts([...list, ...alertes].map(annonceToPost));
      setNotifications([
        ...alertes.map((a) => ({ id: `alert-${a.id}`, kind: 'alerte' as const, titre: a.titre, detail: a.detail ?? a.contenu ?? '', createdAt: a.createdAt ?? new Date().toISOString(), lu: false })),
        ...list.map((a) => ({ id: `notif-${a.id}`, kind: 'annonce' as const, titre: a.titre, detail: a.contenu ?? '', createdAt: a.createdAt ?? new Date().toISOString(), lu: false })),
      ].sort((x, y) => y.createdAt.localeCompare(x.createdAt)));
    }
    if (feed.status === 'fulfilled') setPosts(feed.value.posts);
    if (charges.status === 'fulfilled') applyCharges(charges.value);
    if (mine.status === 'fulfilled') setIncidents(mine.value.incidents);
    if (comptes.status === 'fulfilled') setComptesVisibles(comptes.value.visible);
    if (people.status === 'fulfilled') setContacts(people.value.contacts);
    if (chat.status === 'fulfilled') {
      setMessages((prev) => {
        const others = prev.filter((m) => m.channelId !== 'batiment');
        return [...others, ...chat.value.messages];
      });
    }

    const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    setOfflineMessage(failure && failure.reason instanceof ApiError && failure.reason.status === 0 ? failure.reason.message : null);
  }, [applyCharges]);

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
    let retry: ReturnType<typeof setTimeout> | undefined;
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
      const restore = async () => {
        try {
          const account = await resumeSession();
          if (!active) return;
          if (account) await enter(account);
          else setAuthStatus('signedOut');
        } catch {
          if (!active) return;
          setAuthStatus('unreachable');
          retry = setTimeout(() => void restore(), 4000);
        }
      };
      await restore();
    })();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [enter, resetData]);

  // ---- Real-time events ---------------------------------------------------------------

  useEffect(() => {
    const socket = getAppSocket();

    const onNotification = (data: { id?: string; titre: string; detail?: string; contenu?: string; isAlerte?: boolean; kind?: NotificationKind }) => {
      const kind = data.kind || (data.isAlerte ? 'alerte' : 'annonce');
      // Same id as after a reload, so a notification read now stays read later.
      const prefix = kind === 'alerte' ? 'alert' : kind === 'annonce' ? 'notif' : 'rt';
      const id = data.id && kind === 'paiement' ? data.id : data.id ? `${prefix}-${data.id}${prefix === 'rt' ? `-${Date.now()}` : ''}` : newId('notif');
      const notif: AppNotification = {
        id,
        kind,
        // Announcements are the syndic's own words; the rest is written by the server.
        titre: kind === 'paiement' || kind === 'maintenance' ? t(data.titre) : data.titre,
        detail: kind === 'paiement' || kind === 'maintenance' ? t(data.detail ?? '') : data.detail || data.contenu || '',
        lu: false,
        createdAt: new Date().toISOString(),
      };
      // A payment or a new charge: the amounts follow, and the notice is rebuilt from them.
      if (kind === 'paiement') api<ServerCharges>('/me/charges').then(applyCharges).catch(() => {});
      // The status of a report: its notice is rebuilt from the reports, loaded again below.
      else if (kind !== 'maintenance') setNotifications((prev) => [notif, ...prev.filter((n) => n.id !== id)]);
      // Sent again by the syndic: unread again.
      setReadIds((prev) => (prev.has(id) ? new Set([...prev].filter((r) => r !== id)) : prev));
      if (notif.kind === 'annonce' || notif.kind === 'alerte') {
        setAnnoncePosts((prev) => [annonceToPost({ id: data.id ?? id, titre: data.titre, contenu: notif.detail, createdAt: notif.createdAt }), ...prev.filter((p) => p.id !== `ann-${data.id}`)]);
      }
      // One of my reports changed status: the list follows without reopening the screen.
      if (notif.kind === 'maintenance') {
        api<{ incidents: Incident[] }>('/me/incidents').then((r) => setIncidents(r.incidents)).catch(() => {});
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
    const onPostUpdated = (u: { id: string; likes?: number; comments?: number }) => {
      if (u.comments !== undefined) {
        api<{ posts: Post[] }>('/posts').then((r) => setPosts(r.posts)).catch(() => {});
      }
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
  }, [applyCharges]);

  // Back after a cut (server restart, tunnel, phone asleep): live messages sent meanwhile were
  // missed, so everything is loaded again.
  useEffect(() => {
    if (authStatus !== 'signedIn') return;
    const socket = getAppSocket();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const reload = () => void loadAll();
    // Refused because the access token expired: Socket.IO does not retry by itself then.
    const onRefused = () => {
      if (socket.active) return;
      clearTimeout(retry);
      retry = setTimeout(() => {
        refreshSession().then((ok) => ok && socket.connect()).catch(() => socket.connect());
      }, 3000);
    };
    socket.io.on('reconnect', reload);
    socket.on('connect_error', onRefused);
    const device = DeviceState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      reload();
      if (!socket.connected) socket.connect();
    });
    return () => {
      clearTimeout(retry);
      socket.io.off('reconnect', reload);
      socket.off('connect_error', onRefused);
      device.remove();
    };
  }, [authStatus, loadAll]);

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

  const allNotifications = useMemo(
    () => [...notifications, ...chargeNotices(paiements, noticesSince), ...incidentNotices(incidents, noticesSince)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [notifications, paiements, incidents, noticesSince],
  );

  const markAllRead = useCallback(() => {
    setReadIds((prev) => {
      const next = new Set(prev);
      allNotifications.forEach((n) => next.add(n.id));
      persistRead(next);
      return next;
    });
  }, [allNotifications, persistRead]);

  const notificationsWithRead = useMemo(() => allNotifications.map((n) => ({ ...n, lu: readIds.has(n.id) })), [allNotifications, readIds]);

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
    comptesVisibles,
    paiements,
    posts: feed,
    messages,
    contacts,
    incidents,
    notifications: notificationsWithRead,
    unreadCount: notificationsWithRead.filter((n) => !n.lu).length,
    activeBanner,
    refreshing,
    loaded,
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
      const { account } = await api<{ account: ServerAccount }>('/me', { method: 'PUT', body: { email: update.email.trim().toLowerCase(), telephone: update.telephone.trim(), ...(update.motDePasse ? { motDePasse: update.motDePasse } : {}) } });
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
            setMessages((list) => list.map((m) => (m.id === clientId ? { ...m, pending: false, failed: res?.message ?? t('Non envoyé') } : m)));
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

    async reportIncident({ photoUri, ...input }) {
      const photoUrl = photoUri ? await uploadPostImage(photoUri) : undefined;
      const { incident } = await api<{ incident: Incident }>('/me/incidents', { method: 'POST', body: { ...input, photoUrl } });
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
