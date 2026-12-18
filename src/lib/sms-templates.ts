// LE TEXTE EXACT DE TOUS LES SMS. Modifiez-les ici, et uniquement ici.
// Conseil : rester sous 160 caractères (1 SMS facturé) et éviter les
// émojis (ils font passer le message en "unicode", 70 caractères par SMS).
import { env } from "./env";
import { dayStart, fmtDayShort, fmtTime, toLocal } from "./dates";
import type { Business } from "./types";

type AppointmentContext = {
  business: Business;
  startsAt: string; // ISO
  serviceName: string;
  staffName: string;
  token: string; // lien secret du rendez-vous
};

function parts(ctx: AppointmentContext) {
  const start = toLocal(ctx.startsAt, ctx.business.timezone);
  return {
    day: fmtDayShort(start), // "mar. 22/12"
    time: fmtTime(start), // "14h30"
    link: `${env.appUrl}/rdv/${ctx.token}`,
  };
}

export const smsTemplates = {
  confirmation(ctx: AppointmentContext) {
    const p = parts(ctx);
    return `${ctx.business.name} : RDV confirmé le ${p.day} à ${p.time}, ${ctx.serviceName} avec ${ctx.staffName}. Gérer/annuler : ${p.link}`;
  },

  reminderDayBefore(ctx: AppointmentContext) {
    const p = parts(ctx);
    return `Rappel ${ctx.business.name} : RDV demain à ${p.time} (${ctx.serviceName}). Empêchement ? Annulez pour libérer la place : ${p.link}`;
  },

  reminderSameDay(ctx: AppointmentContext) {
    const p = parts(ctx);
    const where = ctx.business.address ? `, ${ctx.business.address}` : "";
    return `${ctx.business.name} : à tout à l'heure, ${p.time}${where}. Imprévu ? ${p.link}`;
  },

  rescheduled(ctx: AppointmentContext) {
    const p = parts(ctx);
    return `${ctx.business.name} : votre RDV est déplacé au ${p.day} à ${p.time} (${ctx.serviceName} avec ${ctx.staffName}). Détails : ${p.link}`;
  },

  cancelled(ctx: AppointmentContext) {
    const p = parts(ctx);
    return `${ctx.business.name} : votre RDV du ${p.day} à ${p.time} (${ctx.serviceName}) est annulé. Pour reprendre RDV : ${env.appUrl}/reserver`;
  },

  waitlistJoined(ctx: { business: Business; dateISO: string; serviceName: string }) {
    const day = fmtDayShort(dayStart(ctx.dateISO, ctx.business.timezone));
    return `${ctx.business.name} : vous êtes sur la liste d'attente pour ${ctx.serviceName} le ${day}. Nous vous prévenons par SMS si une place se libère.`;
  },

  waitlistOffer(ctx: { business: Business; dateISO: string; serviceName: string; token: string }) {
    const day = fmtDayShort(dayStart(ctx.dateISO, ctx.business.timezone));
    return `${ctx.business.name} : une place s'est libérée le ${day} pour ${ctx.serviceName} ! Premier arrivé, premier servi : ${env.appUrl}/attente/${ctx.token}`;
  },
};
