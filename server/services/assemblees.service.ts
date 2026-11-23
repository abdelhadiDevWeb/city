import mongoose from "mongoose";
import { Appartement } from "../models/Appartement";
import { Assemblee, type AssembleeDocument, type Choix, type IResolution, type Majorite } from "../models/Assemblee";
import { Batiment } from "../models/Batiment";
import { AppError } from "../utils/AppError";

type Statut = "Approuvée" | "Rejetée" | "En cours";

// Outcome of a resolution under Algerian/French co-ownership majority rules, computed from the
// recorded votes (in tantièmes) and the total tantièmes of the residence (quorumTotal):
//   Art. 24 simple majority   : pour > contre among votes cast
//   Art. 25 absolute majority : pour > 50 % of all tantièmes
//   Art. 26 double majority   : pour ≥ 2/3 of all tantièmes
// While the vote is open a resolution that hasn't reached its threshold stays "En cours";
// once closed it is either approved or rejected.
export function outcome(majorite: Majorite, pour: number, contre: number, total: number, cloturee: boolean): Statut {
  let approved: boolean;
  if (majorite.startsWith("Art. 24")) approved = pour > contre && pour > 0;
  else if (majorite.startsWith("Art. 25")) approved = pour > total / 2;
  else approved = pour >= (total * 2) / 3;
  if (approved) return "Approuvée";
  return cloturee ? "Rejetée" : "En cours";
}

function resolutionJson(sessionId: string, r: IResolution, total: number) {
  const sum = (c: Choix, field: "tantiemes" | "count") =>
    r.votes.filter((v) => v.choix === c).reduce((s, v) => s + (field === "count" ? 1 : v.tantiemes), 0);
  const pour = sum("pour", "tantiemes");
  const contre = sum("contre", "tantiemes");
  return {
    id: String(r._id),
    sessionId,
    numero: r.numero,
    titre: r.titre,
    description: r.description,
    majoriteRequise: r.majoriteRequise,
    pourTantiemes: pour,
    contreTantiemes: contre,
    abstentionTantiemes: sum("abstention", "tantiemes"),
    pourVotes: sum("pour", "count"),
    contreVotes: sum("contre", "count"),
    abstentionVotes: sum("abstention", "count"),
    totalVotants: r.votes.length,
    cloturee: r.cloturee,
    statut: outcome(r.majoriteRequise, pour, contre, total, r.cloturee),
  };
}

function sessionJson(a: AssembleeDocument) {
  return {
    id: String(a._id),
    titre: a.titre,
    type: a.type,
    date: a.date,
    heure: a.heure,
    lieu: a.lieu,
    quorumTantiemes: a.quorumTantiemes,
    quorumTotal: a.quorumTotal,
    presidentsSeance: a.presidentsSeance,
    scrutateurs: a.scrutateurs,
    secretaire: a.secretaire,
    statut: a.statut,
    ordreDuJour: a.ordreDuJour,
  };
}

export async function listAssemblees(idResidence: string) {
  const sessions = await Assemblee.find({ idResidence: new mongoose.Types.ObjectId(idResidence) }).sort({ date: -1, createdAt: -1 });
  return {
    sessions: sessions.map(sessionJson),
    resolutions: sessions.flatMap((s) => s.resolutions.map((r) => resolutionJson(String(s._id), r, s.quorumTotal))),
  };
}

async function find(idResidence: string, id: string): Promise<AssembleeDocument> {
  const a = await Assemblee.findOne({ _id: id, idResidence });
  if (!a) throw new AppError(404, "Assemblée introuvable");
  return a;
}

function assertOpen(a: AssembleeDocument) {
  if (a.statut === "Clôturée") throw new AppError(409, "Cette assemblée est clôturée");
}

type SessionInput = Partial<{
  titre: string;
  type: "AGO" | "AGE";
  date: string;
  heure: string;
  lieu: string;
  quorumTantiemes: number;
  quorumTotal: number;
  presidentsSeance: string;
  scrutateurs: string;
  secretaire: string;
  statut: "Convoquée" | "En cours" | "Clôturée";
  ordreDuJour: string[];
}>;

export async function createAssemblee(idResidence: string, input: SessionInput & { titre: string; type: "AGO" | "AGE"; date: string }) {
  const a = await Assemblee.create({
    idResidence,
    ...input,
    ordreDuJour: input.ordreDuJour?.length ? input.ordreDuJour : ["1. Vérification du quorum", "2. Élection du bureau", "3. Vote des résolutions"],
  });
  return sessionJson(a);
}

export async function updateAssemblee(idResidence: string, id: string, input: SessionInput) {
  const a = await find(idResidence, id);
  if (a.statut === "Clôturée" && input.statut !== undefined && input.statut !== "Clôturée") {
    throw new AppError(409, "Une assemblée clôturée ne peut pas être rouverte");
  }
  Object.assign(a, input);
  // Closing the assembly closes every resolution: open ones become approved or rejected.
  if (input.statut === "Clôturée") for (const r of a.resolutions) r.cloturee = true;
  await a.save();
  return sessionJson(a);
}

export async function deleteAssemblee(idResidence: string, id: string) {
  const a = await find(idResidence, id);
  if (a.resolutions.some((r) => r.votes.length > 0)) {
    throw new AppError(409, "Des votes ont été enregistrés : clôturez l'assemblée au lieu de la supprimer (procès-verbal).");
  }
  await a.deleteOne();
}

export async function addResolution(
  idResidence: string,
  id: string,
  input: { titre: string; description?: string; majoriteRequise: Majorite },
) {
  const a = await find(idResidence, id);
  assertOpen(a);
  a.resolutions.push({
    numero: a.resolutions.length + 1,
    titre: input.titre,
    description: input.description || input.titre,
    majoriteRequise: input.majoriteRequise,
    votes: [],
    cloturee: false,
  } as never);
  await a.save();
  return resolutionJson(String(a._id), a.resolutions.at(-1)!, a.quorumTotal);
}

export async function closeResolution(idResidence: string, id: string, resolutionId: string) {
  const a = await find(idResidence, id);
  const r = a.resolutions.find((x) => String(x._id) === resolutionId);
  if (!r) throw new AppError(404, "Résolution introuvable");
  r.cloturee = true;
  await a.save();
  return resolutionJson(String(a._id), r, a.quorumTotal);
}

// Records one flat's vote. A flat votes once per resolution; its weight is entered in tantièmes.
export async function recordVote(
  idResidence: string,
  id: string,
  resolutionId: string,
  input: { choix: Choix; tantiemes: number; idAppartement?: string | null },
) {
  const a = await find(idResidence, id);
  assertOpen(a);
  const r = a.resolutions.find((x) => String(x._id) === resolutionId);
  if (!r) throw new AppError(404, "Résolution introuvable");
  if (r.cloturee) throw new AppError(409, "Le vote de cette résolution est clos");

  let idAppartement: mongoose.Types.ObjectId | null = null;
  if (input.idAppartement) {
    const flat = await Appartement.findById(input.idAppartement);
    const inResidence = flat ? await Batiment.exists({ _id: flat.idBatiment, idResidence }) : null;
    if (!flat || !inResidence) throw new AppError(404, "Appartement introuvable dans cette résidence");
    if (r.votes.some((v) => v.idAppartement?.equals(flat._id))) {
      throw new AppError(409, `L'appartement ${flat.nom} a déjà voté cette résolution`);
    }
    idAppartement = flat._id;
  }

  const castSoFar = r.votes.reduce((s, v) => s + v.tantiemes, 0);
  if (castSoFar + input.tantiemes > a.quorumTotal) {
    throw new AppError(409, `Le total des voix dépasserait les ${a.quorumTotal} tantièmes de la résidence`);
  }

  r.votes.push({ choix: input.choix, tantiemes: input.tantiemes, idAppartement, createdAt: new Date() });
  if (a.statut === "Convoquée") a.statut = "En cours";
  await a.save();
  return resolutionJson(String(a._id), r, a.quorumTotal);
}
