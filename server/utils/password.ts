export const PASSWORD_POLICY = /^(?=.*[a-zA-Z])(?=.*\d).{8,128}$/;
export const PASSWORD_POLICY_MESSAGE = "Le mot de passe doit contenir au moins 8 caractères, dont une lettre et un chiffre.";
export const PASSWORD_COMMON_MESSAGE = "Ce mot de passe est trop facile à deviner. Choisissez-en un autre.";

// The words people start from. Digits and signs around them ("Password123!") change nothing.
const COURANTS = new Set(
  "password passwort pass motdepasse mdp azerty azertyuiop qwerty qwertyuiop qwertz abc abcd abcde abcdef abcdefg abcdefgh admin administrateur administrator superadmin root user test bonjour salut welcome bienvenue iloveyou jetaime soleil doudou loulou princesse football dragon monkey letmein secret algerie algeria alger oran constantine dzair city syndic resident residence immeuble marhaba habibi mohamed mohammed".split(" "),
);
const REMPLACES: Record<string, string> = { "@": "a", "4": "a", "0": "o", "1": "i", "3": "e", "$": "s", "5": "s" };

export function motDePasseCourant(password: string): boolean {
  if (/0?123456|987654|(\d)\1{4}/.test(password)) return true;
  const base = password.toLowerCase().replace(/^[^a-z@$]+|[^a-z]+$/g, "");
  return COURANTS.has(base) || COURANTS.has(base.replace(/[@4013$5]/g, (c) => REMPLACES[c]!).replace(/[^a-z]/g, ""));
}
