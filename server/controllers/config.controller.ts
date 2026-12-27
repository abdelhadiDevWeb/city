import type { Request, Response } from "express";
import { audit } from "../services/audit.service";
import * as configService from "../services/config.service";
import { assertResidenceWriter, staffScope } from "../services/scope.service";
import { asyncHandler } from "../utils/AppError";

// Residence settings: read by all of its staff, changed by its admin only.

export const getConfig = asyncHandler(async (req, res) => {
  const scope = await staffScope(req);
  res.status(200).json({ ok: true, ...(await configService.getConfig(scope.idResidence)) });
});

type Writer = (idResidence: string, req: Request) => Promise<unknown>;

// Every write: resolve scope, require the admin, run, record it.
function write(action: string, label: string, run: Writer, status = 200) {
  return asyncHandler(async (req: Request, res: Response) => {
    const scope = await staffScope(req);
    assertResidenceWriter(scope);
    const item = await run(scope.idResidence, req);
    await audit(req, {
      action: `config.${action}`,
      targetType: "ConfigResidence",
      targetId: (req.params.id as string | undefined) ?? undefined,
      idResidence: scope.idResidence,
      summary: label,
      details: Object.keys(req.body ?? {}).length ? { changes: req.body } : undefined,
    });
    res.status(status).json({ ok: true, item });
  });
}

const id = (req: Request) => req.params.id as string;

export const updateAutomatisation = write("automatisation.update", "Automatisation modifiée", (r, req) => configService.updateAutomatisation(r, req.body));

export const addChargeType = write("charge.add", "Type de charge ajouté", (r, req) => configService.addChargeType(r, req.body), 201);
export const toggleChargeType = write("charge.toggle", "Type de charge activé/désactivé", (r, req) => configService.toggleChargeType(r, id(req)));
export const updateChargeType = write("charge.update", "Type de charge modifié", (r, req) => configService.updateChargeType(r, id(req), req.body));
export const deleteChargeType = write("charge.delete", "Type de charge supprimé", (r, req) => configService.deleteChargeType(r, id(req)));

export const addIncidentType = write("incident.add", "Type d'incident ajouté", (r, req) => configService.addIncidentType(r, req.body), 201);
export const toggleIncidentType = write("incident.toggle", "Type d'incident activé/désactivé", (r, req) => configService.toggleIncidentType(r, id(req)));
export const updateIncidentType = write("incident.update", "Type d'incident modifié", (r, req) => configService.updateIncidentType(r, id(req), req.body));
export const deleteIncidentType = write("incident.delete", "Type d'incident supprimé", (r, req) => configService.deleteIncidentType(r, id(req)));

export const addPaymentMode = write("paiement.add", "Mode de paiement ajouté", (r, req) => configService.addPaymentMode(r, req.body), 201);
export const togglePaymentMode = write("paiement.toggle", "Mode de paiement activé/désactivé", (r, req) => configService.togglePaymentMode(r, id(req)));
export const updatePaymentMode = write("paiement.update", "Mode de paiement modifié", (r, req) => configService.updatePaymentMode(r, id(req), req.body));
export const deletePaymentMode = write("paiement.delete", "Mode de paiement supprimé", (r, req) => configService.deletePaymentMode(r, id(req)));
