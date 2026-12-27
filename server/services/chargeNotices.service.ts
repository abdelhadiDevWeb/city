import { Charge, type ChargeDocument } from "../models/Charge";
import { notifyUser } from "../socket";
import { formatMontant, round2 } from "../utils/format";
import { dispatchMobilePushForResidence } from "./push.service";

// What a resident is told about their money: live in an open app, push for a closed one.
// The app also rebuilds these notices from /me/charges, with the same ids, so one missed
// while offline is still listed (and one already read stays read).

type Notice = { id: string; titre: string; detail: string };

function send(idResidence: string, userIds: string[], notice: (userId: string) => Notice): void {
  for (const userId of userIds) {
    notifyUser(userId, {
      ...notice(userId),
      isAlerte: false,
      niveau: "info",
      audience: "Vous",
      canaux: ["Application"],
      date: new Date().toLocaleDateString("fr-FR"),
      idResidence,
      webUrl: "/dashboard/finances",
      mobileRoute: "/payments",
      kind: "paiement",
    });
  }
}

export async function notifyPaiement(
  charge: Pick<ChargeDocument, "idResidence" | "idUser" | "reference" | "datePaiement">,
  montant: number,
): Promise<void> {
  if (!charge.idUser) return;
  const idResidence = String(charge.idResidence);
  const userId = String(charge.idUser);
  const dettes = await Charge.find({ idResidence: charge.idResidence, idUser: charge.idUser, statut: "impaye" }, { totalDu: 1 });
  const reste = round2(dettes.reduce((sum, c) => sum + c.totalDu, 0));
  const notice = {
    id: `paid-${charge.reference}-${charge.datePaiement?.getTime()}`,
    titre: "Paiement enregistré",
    detail: `${formatMontant(montant)} reçus. ${reste > 0 ? `Reste à payer : ${formatMontant(reste)}.` : "Vous êtes à jour."}`,
  };
  send(idResidence, [userId], () => notice);
  void dispatchMobilePushForResidence(idResidence, { ...notice, kind: "paiement", route: "/payments" }, { userIds: [userId] });
}

export function notifyRappel(idResidence: string, userId: string, le: Date, totalDu: number): void {
  const notice = {
    id: `rappel-${le.getTime()}`,
    titre: "Rappel : charges à payer",
    detail: `Il reste ${formatMontant(totalDu)} à payer. Si vous venez de payer, ignorez ce message.`,
  };
  send(idResidence, [userId], () => notice);
  void dispatchMobilePushForResidence(idResidence, { ...notice, kind: "paiement", route: "/payments" }, { userIds: [userId] });
}

export function notifyNouvellesCharges(idResidence: string, titre: string, charges: { id: string; idUser: string; montant: number }[]): void {
  const parMontant = new Map<number, string[]>();
  for (const c of charges) {
    send(idResidence, [c.idUser], () => ({ id: `due-${c.id}`, titre, detail: `${formatMontant(c.montant)} à payer.` }));
    parMontant.set(c.montant, [...(parMontant.get(c.montant) ?? []), c.idUser]);
  }
  // One push request per amount rather than one per resident.
  void (async () => {
    for (const [montant, userIds] of parMontant) {
      await dispatchMobilePushForResidence(idResidence, { id: "charges", titre, detail: `${formatMontant(montant)} à payer.`, kind: "paiement", route: "/payments" }, { userIds });
    }
  })();
}
