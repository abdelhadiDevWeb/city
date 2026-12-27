// Field names follow the server models (server/models/*.ts) so the mock data can later be
// swapped for real API responses without touching the screens.

export type Resident = {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  idAppartement: string | null;
  idBatiment: string | null;
  idResidence?: string | null;
  createdAt: string;
  logement?: Logement;
};

export type Logement = {
  residence: string;
  localisation: string;
  batiment: string;
  etage: number;
  appartement: string;
};

export type Abonnement = {
  id: string;
  nom: string;
  prix: number;
  duree: number;
  avantages: string[];
};

export type Souscription = {
  id: string;
  abonnement: Abonnement;
  debut: string;
  fin: string;
  statutPaiement: boolean;
};

export type PaiementStatut = 'paye' | 'en_attente' | 'echoue';

export type Paiement = {
  id: string;
  libelle: string;
  categorie: 'charges' | 'abonnement' | 'travaux';
  montant: number;
  date: string;
  // Month the charge is for ("2026-11"), or the month it was created.
  mois: string;
  // As recorded by the syndic ("Carte CIB", "Espèces", ...).
  methode: string;
  reference: string;
  statut: PaiementStatut;
  // When the resident was reminded of it.
  rappelLe?: string | null;
};

export type Author = {
  id: string;
  prenom: string;
  nom: string;
  role: 'syndic' | 'resident';
  logement?: string;
};

export type Comment = {
  id: string;
  author: Author;
  text: string;
  createdAt: string;
  canDelete?: boolean;
};

export type Post = {
  id: string;
  author: Author;
  kind: 'annonce' | 'post';
  text: string;
  imageUrl?: string;
  createdAt: string;
  likes: number;
  liked: boolean;
  comments: Comment[];
  // Set by the server: the viewer wrote it (or moderates).
  canDelete?: boolean;
  event?: { titre: string; date: string; lieu: string; imageUrl?: string };
};

export type ChatMessage = {
  id: string;
  author: Author;
  text: string;
  createdAt: string;
  channelId?: string;
  recipientId?: string;
  batimentId?: string;
  // Sent from this device, waiting for the server's copy.
  pending?: boolean;
  // Set when sending failed (reason shown to the user).
  failed?: string;
};

export type NotificationKind = 'like' | 'comment' | 'annonce' | 'alerte' | 'paiement' | 'chat' | 'abonnement' | 'maintenance';

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  titre: string;
  detail: string;
  createdAt: string;
  lu: boolean;
};
