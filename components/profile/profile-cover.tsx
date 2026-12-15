"use client";

import Image from "next/image";
import { Camera, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { Dialog } from "@/components/ui/dialog";
import { ProfileImageCrop, encodeProfileCrop } from "@/components/profile/profile-image-crop";

const optimizeCover = (canvas: HTMLCanvasElement) => encodeProfileCrop(canvas, "cover");

export function ProfileCover({ src, locale, editable = false }: { src: string | null; locale: string; editable?: boolean }) {
  const en = locale === "en";
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [busy,setBusy] = useState(false);
  const [cropFile,setCropFile] = useState<File | null>(null);
  const [confirmRemove,setConfirmRemove] = useState(false);
  const [pendingUpload,setPendingUpload] = useState<File | null>(null);
  const [message,setMessage] = useState("");
  const [failed,setFailed] = useState<string | null>(null);
  useToastMessage(message);
  async function change(file?: File, remove = false) {
    if (lock.current || (!file && !remove)) return;
    lock.current = true; setBusy(true);
    try {
      const body = new FormData();
      if (file) { body.set("cover", file); setPendingUpload(file); }
      const response = await fetch("/api/account/profile", { method: remove ? "DELETE" : "POST", ...(remove ? {} : { body }) });
      if (!response.ok) { setMessage(en ? "Cover could not be updated. Refresh and try again." : "La couverture n’a pas pu être modifiée. Actualisez et réessayez."); return; }
      setMessage(remove ? (en ? "Cover removed." : "Couverture supprimée.") : (en ? "Cover updated." : "Couverture mise à jour."));
      setFailed(null); setCropFile(null); setConfirmRemove(false); setPendingUpload(null); router.refresh();
    } catch { setMessage(en ? "Choose a valid image or try again." : "Choisissez une image valide ou réessayez."); }
    finally { lock.current = false; setBusy(false); if(input.current) input.current.value=""; }
  }
  return <div className="relative h-28 overflow-hidden bg-gradient-to-br from-dtsc-blue to-cyan-600 sm:h-44">
    {src && failed !== src && <Image src={src} alt={en ? "Profile cover" : "Couverture du profil"} fill unoptimized sizes="(max-width: 768px) 100vw, 1024px" className="object-cover" onError={() => setFailed(src)} />}
    {editable && <div className="absolute right-2 top-2 flex gap-1">
      <input ref={input} type="file" aria-label={en ? "Choose cover image" : "Choisir une image de couverture"} accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} onChange={e => { if (e.target.files?.[0]) { setPendingUpload(null); setCropFile(e.target.files[0]); } e.target.value = ""; }} />
      <Button type="button" size="icon" variant="secondary" disabled={busy} aria-label={en ? "Change cover" : "Modifier la couverture"} onClick={() => input.current?.click()}><Camera aria-hidden="true"/></Button>
      {src && <Button type="button" size="icon" variant="secondary" disabled={busy} aria-label={en ? "Remove cover" : "Supprimer la couverture"} onClick={() => setConfirmRemove(true)}><Trash2 aria-hidden="true"/></Button>}
    </div>}
    <Dialog open={Boolean(cropFile)} title={en ? "Adjust cover" : "Ajuster la couverture"} onClose={() => { if (!lock.current) setCropFile(null); }} presentation="editor" mobileFullscreen className="max-w-xl">
      {cropFile && <ProfileImageCrop file={cropFile} kind="cover" locale={locale} encode={optimizeCover} onApply={file => { setCropFile(null); void change(file); }} onCancel={() => setCropFile(null)} />}
    </Dialog>
    <Dialog open={confirmRemove} title={en ? "Remove cover?" : "Supprimer la couverture ?"} onClose={() => { if (!lock.current) setConfirmRemove(false); }}>
      <p className="text-sm text-dtsc-muted">{en ? "Your profile will use the default cover." : "Votre profil affichera la couverture par défaut."}</p><div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmRemove(false)}>{en ? "Cancel" : "Annuler"}</Button><Button type="button" variant="destructive" disabled={busy} onClick={() => void change(undefined,true)}>{en ? "Remove" : "Supprimer"}</Button></div>
    </Dialog>
    {editable && pendingUpload && !busy && !cropFile && <div className="absolute bottom-2 right-2 flex gap-1"><Button type="button" size="sm" variant="secondary" onClick={() => void change(pendingUpload)}>{en ? "Retry upload" : "Réessayer l’envoi"}</Button><Button type="button" size="sm" variant="secondary" onClick={() => setPendingUpload(null)}>{en ? "Cancel" : "Annuler"}</Button></div>}
    {busy && <span role="status" className="absolute left-2 top-2 rounded-md bg-dtsc-surface px-2 py-1 text-sm text-dtsc-ink">{en ? "Updating…" : "Mise à jour…"}</span>}
  </div>;
}
