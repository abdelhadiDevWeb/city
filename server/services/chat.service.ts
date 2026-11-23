import mongoose, { type Types } from "mongoose";
import { Appartement } from "../models/Appartement";
import { Batiment } from "../models/Batiment";
import { Message, type MessageChannel, type MessageDocument } from "../models/Message";
import { User, type UserDocument } from "../models/User";
import { AppError } from "../utils/AppError";
import { trustedFilter } from "../utils/mongo";

const trusted = trustedFilter;
const PAGE_SIZE = 50;

export type ChatAuthor = { id: string; prenom: string; nom: string; role: "resident"; logement?: string };

export type ChatMessageDto = {
  id: string;
  author: ChatAuthor;
  text: string;
  createdAt: string;
  channelId: MessageChannel;
  recipientId?: string;
  batimentId?: string;
  // Echoed back so the sender can replace its optimistic copy.
  clientId?: string;
};

// Resident identity as shown in chat, e.g. "Bât. A · Appt 12".
export async function authorsById(ids: Types.ObjectId[]): Promise<Map<string, ChatAuthor>> {
  const users = ids.length ? await User.find({ _id: trusted({ $in: ids }) }) : [];
  const [batiments, appartements] = await Promise.all([
    Batiment.find({ _id: trusted({ $in: users.flatMap((u) => (u.idBatiment ? [u.idBatiment] : [])) }) }),
    Appartement.find({ _id: trusted({ $in: users.flatMap((u) => (u.idAppartement ? [u.idAppartement] : [])) }) }),
  ]);
  const batById = new Map(batiments.map((b) => [String(b._id), b.nom]));
  const aptById = new Map(appartements.map((a) => [String(a._id), a.nom]));
  return new Map(
    users.map((u) => {
      const bat = u.idBatiment ? batById.get(String(u.idBatiment)) : undefined;
      const apt = u.idAppartement ? aptById.get(String(u.idAppartement)) : undefined;
      const logement = bat ? `${bat}${apt ? ` · Appt ${apt}` : ""}` : undefined;
      return [String(u._id), { id: String(u._id), prenom: u.prenom, nom: u.nom, role: "resident" as const, logement }];
    }),
  );
}

function toDto(m: MessageDocument, authors: Map<string, ChatAuthor>, clientId?: string): ChatMessageDto {
  const author = authors.get(String(m.idAuthor)) ?? { id: String(m.idAuthor), prenom: "Résident", nom: "", role: "resident" as const };
  return {
    id: String(m._id),
    author,
    text: m.text,
    createdAt: m.createdAt.toISOString(),
    channelId: m.channel,
    recipientId: m.idRecipient ? String(m.idRecipient) : undefined,
    batimentId: m.idBatiment ? String(m.idBatiment) : undefined,
    ...(clientId ? { clientId } : {}),
  };
}

async function loadResident(userId: string): Promise<UserDocument> {
  const user = await User.findById(userId);
  if (!user || !user.idResidence) throw new AppError(403, "Aucune résidence attribuée");
  return user;
}

// Who receives a message is decided from server-side data only, never from the client's claims.
export async function postMessage(
  userId: string,
  input: { channel: MessageChannel; recipientId?: string; text: string; clientId?: string },
): Promise<{ dto: ChatMessageDto; rooms: string[] }> {
  const author = await loadResident(userId);
  const text = input.text.trim();
  if (!text) throw new AppError(400, "Message vide");
  if (text.length > 2000) throw new AppError(400, "Message trop long (2000 caractères max)");

  let rooms: string[];
  let idRecipient: Types.ObjectId | null = null;
  let idBatiment: Types.ObjectId | null = null;

  if (input.channel === "direct") {
    if (!input.recipientId || !mongoose.Types.ObjectId.isValid(input.recipientId) || input.recipientId === userId) {
      throw new AppError(400, "Destinataire invalide");
    }
    const recipient = await User.findById(input.recipientId);
    if (!recipient || !recipient.idResidence || !recipient.idResidence.equals(author.idResidence!)) {
      throw new AppError(403, "Vous ne pouvez écrire qu'aux résidents de votre résidence");
    }
    idRecipient = recipient._id;
    rooms = [`user:${recipient.id}`, `user:${author.id}`];
  } else if (input.channel === "batiment") {
    if (!author.idBatiment) throw new AppError(403, "Aucun bâtiment attribué");
    idBatiment = author.idBatiment;
    rooms = [`chat:batiment:${author.idBatiment}`];
  } else {
    rooms = [`chat:residence:${author.idResidence}`];
  }

  const message = await Message.create({
    idResidence: author.idResidence!,
    channel: input.channel,
    idBatiment,
    idAuthor: author._id,
    idRecipient,
    text,
  });
  const authors = await authorsById([author._id]);
  return { dto: toDto(message, authors, input.clientId), rooms };
}

export async function listMessages(
  userId: string,
  query: { channel: MessageChannel; withUser?: string; before?: Date },
): Promise<ChatMessageDto[]> {
  const user = await loadResident(userId);
  const filter: Record<string, unknown> = { idResidence: user.idResidence, channel: query.channel };

  if (query.channel === "batiment") {
    if (!user.idBatiment) return [];
    filter.idBatiment = user.idBatiment;
  } else if (query.channel === "direct") {
    if (!query.withUser || !mongoose.Types.ObjectId.isValid(query.withUser)) throw new AppError(400, "Interlocuteur invalide");
    const other = new mongoose.Types.ObjectId(query.withUser);
    filter.$or = [
      { idAuthor: user._id, idRecipient: other },
      { idAuthor: other, idRecipient: user._id },
    ];
  }
  if (query.before) filter.createdAt = { $lt: query.before };

  const messages = await Message.find(trusted(filter)).sort({ createdAt: -1 }).limit(PAGE_SIZE);
  const authorIds = [...new Set(messages.map((m) => String(m.idAuthor)))].map((id) => new mongoose.Types.ObjectId(id));
  const authors = await authorsById(authorIds);
  return messages.reverse().map((m) => toDto(m, authors));
}

// Neighbours a resident can message: everyone else in the same residence.
export async function listContacts(userId: string): Promise<ChatAuthor[]> {
  const user = await loadResident(userId);
  const others = await User.find({ idResidence: user.idResidence, _id: trusted({ $ne: user._id }) }).sort({ prenom: 1 }).limit(500);
  const authors = await authorsById(others.map((u) => u._id));
  return others.flatMap((u) => {
    const author = authors.get(String(u._id));
    return author ? [author] : [];
  });
}

// Staff moderation: remove any message of their residence.
export async function deleteMessage(idResidence: string, messageId: string): Promise<void> {
  const deleted = await Message.findOneAndDelete({ _id: messageId, idResidence });
  if (!deleted) throw new AppError(404, "Message introuvable");
}
