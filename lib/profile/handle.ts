// Optional, account-global, non-public social identifier. Never derived from email.
const reserved = new Set(["admin","administrator","administrateur","root","system","support","help","account","console","app","api","profile","settings","dtsc","dtscplatform","dtsc_platform","moderator","moderateur","security","securite","official","officiel","staff","null","undefined"]);
export function isValidProfileHandle(value: string) {
  return /^[a-z][a-z0-9_]{2,29}$/.test(value) && !reserved.has(value) && !/^(dtsc|admin|support|system|official|officiel)_/.test(value);
}
