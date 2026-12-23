"use client";

import NextImage from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, CheckCircle2, FolderOpen, Pencil, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { PROFILE_SHARED_FIELDS } from "@/lib/profile/visibility-fields";
import { ProfileImageCrop, encodeProfileCrop } from "@/components/profile/profile-image-crop";

type ProfileData = {
  id: string;
  name: string;
  email: string;
  companyName: string | null;
  phone: string | null;
  jobTitle: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  avatarUrl: string | null;
  publicProfileConsent: boolean;
  profileSharedFields?: string[];
  profileHandle?: string | null;
};

const optimizeAvatarFile = (canvas: HTMLCanvasElement) => encodeProfileCrop(canvas, "avatar");

export function ProfileEditor({ user, compact = false, locale = "fr" }: { user: ProfileData; compact?: boolean; locale?: string }) {
  const t = (fr: string, en: string) => locale === "en" ? en : fr;
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || "");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [cropFile,setCropFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [imageBroken, setImageBroken] = useState(false);
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  useToastMessage(message);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl("");
      return;
    }

    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);

    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  useEffect(() => {
    setImageBroken(false);
  }, [previewUrl, avatarUrl]);

  function selectAvatarFile(file: File | null) {
    if (!file || busy.current) return;
    setCropFile(file); setSelectedFile(null);
    if (fileRef.current) fileRef.current.value = "";
  }
  function acceptCrop(file: File) {
    setSelectedFile(file); setCropFile(null);
    setMessage(t("Image optimisée", "Image optimized") + ": " + Math.round(file.size / 1024) + " KB.");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    if (busy.current || selectedFile || cropFile) { if (selectedFile || cropFile) setMessage(t("Envoyez d’abord la photo sélectionnée.", "Upload the selected photo first.")); return; }
    busy.current = true;
    setSaving(true);
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, publicProfileConsent: payload.publicProfileConsent === "on", ...(user.profileSharedFields ? { profileSharedFields: formData.getAll("sharedField") } : {}) }),
      });
      const failure = response.ok ? null : await response.json().catch(() => null);
      setMessage(response.ok ? t("Profil mis à jour.", "Profile updated.") : failure?.error === "HANDLE_TAKEN" ? t("Ce pseudo est déjà utilisé. Choisissez-en un autre.", "This handle is already in use. Choose another.") : response.status === 409 ? t("Le profil a changé. Actualisez puis réessayez.","The profile changed. Refresh and try again.") : response.status === 429 ? t("Trop de tentatives. Réessayez plus tard.","Too many attempts. Try again later.") : t("Impossible de mettre à jour le profil. Vérifiez les champs.", "Unable to update profile. Check the fields."));
      if (response.ok) { setEditorOpen(false); router.refresh(); }
    } catch {
      setMessage(t("Erreur réseau. Vos modifications sont conservées.", "Network error. Your changes are retained."));
    } finally { busy.current = false; setSaving(false); }
  }

  async function uploadAvatar() {
    const file = selectedFile;
    if (!file) {
      setMessage(t("Sélectionnez une image de profil avant l’envoi.", "Choose a profile image before uploading."));
      return;
    }

    if (busy.current) return;
    busy.current = true;
    setUploading(true);
    try {
    const data = new FormData();
    data.set("avatar", file);
    const response = await fetch("/api/account/avatar", {
      method: "POST",
      body: data,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || typeof result?.avatarUrl !== "string") {
      setMessage(response.status === 409 ? t("La photo a changé dans une autre session. Actualisez le profil.", "The photo changed in another session. Refresh your profile.") : t("Impossible d’envoyer cette photo. Réessayez.", "Unable to upload this photo. Try again."));
      return;
    }
    setAvatarUrl(result.avatarUrl);
    setSelectedFile(null);
    if (fileRef.current) {
      fileRef.current.value = "";
    }
    setMessage(t("Photo de profil mise à jour.", "Profile photo updated."));
    router.refresh();
    } catch { setMessage(t("Erreur réseau. Réessayez.", "Network error. Try again.")); }
    finally { busy.current = false; setUploading(false); }
  }

  return (
    <>
      {compact ? <Button type="button" onClick={() => setEditorOpen(true)}><Pencil aria-hidden="true" />{t("Modifier le profil", "Edit profile")}</Button> : <div className="p-6 sm:p-8">
        <div className="border-b border-dtsc-border p-3">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{t("Profil public et professionnel","Public and professional profile")}</p>
          <h3 className="mt-1 text-xl font-black text-dtsc-ink">{user.name}</h3>
          <p className="mt-2 text-sm font-semibold text-dtsc-muted">{user.jobTitle || t("Poste non renseigné","No job title")} · {user.companyName || t("Entreprise non renseignée","No company")}</p>
          <p className="mt-2 line-clamp-3 text-sm leading-6 text-dtsc-muted">{user.bio || t("Complétez votre profil pour améliorer vos échanges, vos publications et votre présence dans DTSC Platform.","Complete your profile for better collaboration and publishing in DTSC Platform.")}</p>
          <Button type="button" onClick={() => setEditorOpen(true)} className="mt-5 rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
            <Camera className="h-4 w-4" />
            {t("Modifier le profil","Edit profile")}
          </Button>
        </div>
      </div>}

      <Dialog open={editorOpen} title={t("Modifier le profil", "Edit profile")} description={t("Mettez à jour votre identité professionnelle et votre photo.", "Update your professional identity and photo.")} onClose={() => { if (!busy.current) { setEditorOpen(false); setCropFile(null); setSelectedFile(null); } }} presentation="editor" mobileFullscreen className="max-w-3xl">
      <form onSubmit={saveProfile} className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <section className="rounded-2xl border border-dtsc-border bg-dtsc-page p-5">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border border-dtsc-border bg-dtsc-soft text-3xl font-black text-dtsc-blue">
                {(previewUrl || avatarUrl) && !imageBroken ? (
                  <NextImage
                    src={previewUrl || avatarUrl}
                    alt=""
                    width={112}
                    height={112}
                    unoptimized
                    className="h-full w-full object-cover"
                    onError={() => {
                      setImageBroken(true);
                      setMessage(t("L’image n’a pas pu être affichée. Sélectionnez une autre photo.", "The image could not be displayed. Choose another photo."));
                    }}
                  />
                ) : (
                  user.name.slice(0, 2).toUpperCase()
                )}
              </div>
              <p className="mt-4 text-sm font-bold text-dtsc-ink">{user.email}</p>
              <p className="mt-1 text-xs leading-5 text-dtsc-muted">{t("PNG, JPG ou WebP. L’image est recadrée en carré et compressée avant l’envoi.", "PNG, JPG or WebP. The image is cropped to a square and compressed before upload.")}</p>
              <input
                ref={fileRef}
                type="file"
                aria-label={t("Choisir une image de profil", "Choose a profile image")}
                tabIndex={-1}
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(event) => selectAvatarFile(event.target.files?.[0] || null)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={saving || uploading || Boolean(cropFile)}
                onClick={() => fileRef.current?.click()}
                className="mt-4 w-full rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft"
              >
                <FolderOpen className="h-4 w-4" />
                {t("Choisir une photo", "Choose photo")}
              </Button>
              {cropFile && <ProfileImageCrop file={cropFile} kind="avatar" locale={locale} encode={optimizeAvatarFile} onApply={acceptCrop} onCancel={() => setCropFile(null)} />}
              {selectedFile && (
                <p className="mt-2 max-w-full truncate rounded-lg bg-dtsc-soft px-3 py-2 text-xs font-bold text-dtsc-blue" title={selectedFile.name}>
                  {selectedFile.name}
                </p>
              )}
              <Button type="button" onClick={uploadAvatar} disabled={uploading || saving || !selectedFile} className="mt-3 w-full rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
                <Upload className="h-4 w-4" />
                {uploading ? t("Envoi…", "Uploading…") : t("Envoyer la photo", "Upload photo")}
              </Button>
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <FormField label={t("Nom complet", "Full name")} hint={t("Nom affiché dans votre profil, vos messages et vos demandes.", "Name shown on your profile, messages and requests.")}>
              <Input name="name" defaultValue={user.name} required minLength={2} maxLength={120} />
            </FormField>
            {user.profileHandle !== undefined && <FormField label={t("Pseudo (facultatif)", "Handle (optional)")} hint={t("3 à 30 caractères : lettres latines, chiffres ou _. Commencez par une lettre. Privé sauf partage explicite.", "3–30 characters: Latin letters, numbers or _. Start with a letter. Private unless explicitly shared.")}><Input name="profileHandle" defaultValue={user.profileHandle || ""} maxLength={30} pattern="[A-Za-z][A-Za-z0-9_]{2,29}" autoComplete="off" spellCheck={false} /></FormField>}
            <FormField label={t("Poste", "Job title")} hint={t("Votre fonction ou responsabilité principale.", "Your main job or responsibility.")}>
              <Input maxLength={140} name="jobTitle" defaultValue={user.jobTitle || ""} placeholder={t("Ex. Responsable opérations", "E.g. Operations manager")} />
            </FormField>
            <FormField label={t("Entreprise", "Company")} hint={t("Organisation principale associée à votre profil.", "Main organization associated with your profile.")}>
              <Input maxLength={160} name="companyName" defaultValue={user.companyName || ""} />
            </FormField>
            <FormField label={t("Téléphone", "Phone")} hint={t("Numéro utile pour les échanges autorisés et le support.", "Phone number for authorized exchanges and support.")}>
              <Input maxLength={40} name="phone" defaultValue={user.phone || ""} />
            </FormField>
            <FormField label={t("Localisation", "Location")} hint={t("Ville et pays à afficher dans votre contexte professionnel.", "City and country for your professional profile.")}>
              <Input maxLength={120} name="location" defaultValue={user.location || ""} placeholder={t("Ville, pays", "City, country")} />
            </FormField>
            <FormField label={t("Site ou portfolio", "Website or portfolio")} hint={t("Lien public vers votre site, portfolio ou profil professionnel.", "Public link to your website, portfolio or professional profile.")}>
              <Input maxLength={180} name="website" defaultValue={user.website || ""} placeholder="https://..." />
            </FormField>
            <FormField label={t("Bio professionnelle", "Professional bio")} hint={t("Résumé court de votre rôle, vos responsabilités et votre expertise.", "Short summary of your role, responsibilities and expertise.")} className="sm:col-span-2">
              <textarea
                name="bio"
                maxLength={800}
                defaultValue={user.bio || ""}
                placeholder={t("Résumé court de votre rôle, vos responsabilités et votre expertise.", "Short summary of your role, responsibilities and expertise.")}
                className="min-h-28 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm leading-7 text-dtsc-ink outline-none focus:border-dtsc-focus"
              />
            </FormField>
            <label className="flex items-start gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 text-sm leading-6 text-dtsc-muted sm:col-span-2">
              <input name="publicProfileConsent" type="checkbox" defaultChecked={user.publicProfileConsent} className="mt-1 h-4 w-4 accent-cyan-500" />
              <span>
                {t("J’autorise l’affichage de mon nom, de ma fonction et de ma photo sur les publications publiques DTSC dont je suis auteur. Cette option peut être retirée à tout moment.", "I allow my name, job title and photo to appear on public DTSC publications I author. This consent can be withdrawn at any time.")}
              </span>
            </label>
            {user.profileSharedFields && <fieldset className="space-y-2 border-t border-dtsc-border pt-3 sm:col-span-2">
              <legend className="font-semibold text-dtsc-ink">{t("Mon profil partagé", "My shared profile")}</legend>
              <p className="text-sm text-dtsc-muted">{t("Visible uniquement aux contacts acceptés et aux membres de votre organisation active. Activez le nom pour ouvrir le profil. Les autres champs restent privés par défaut. Ce réglage ne change pas le consentement des publications publiques.", "Only accepted contacts and members of your active organization may view this profile. Enable name to open the profile. Other fields are private by default. This does not change public publication consent.")}</p>
              {PROFILE_SHARED_FIELDS.map(field => {
                const labels = { name: t("Nom", "Name"), handle: t("Pseudo", "Handle"), avatar: t("Avatar", "Avatar"), cover: t("Couverture", "Cover"), jobTitle: t("Fonction déclarée", "Declared job title"), companyName: t("Entreprise déclarée", "Declared company"), bio: t("Biographie", "Biography"), location: t("Localisation", "Location"), website: t("Site web", "Website"), posts: t("Publications autorisées", "Authorized posts") };
                return <label key={field} className="flex min-h-11 items-center gap-3 text-sm text-dtsc-ink"><input type="checkbox" name="sharedField" value={field} defaultChecked={user.profileSharedFields?.includes(field)} className="size-4 accent-cyan-600"/>{labels[field]}</label>;
              })}
            </fieldset>}
            <Button type="submit" disabled={saving || uploading || Boolean(selectedFile) || Boolean(cropFile)} className="sm:col-span-2">
              <CheckCircle2 className="h-4 w-4" />
              {saving ? t("Enregistrement…", "Saving…") : t("Enregistrer le profil", "Save profile")}
            </Button>
          </section>
        </div>
      </form>
      </Dialog>
    </>
  );
}
