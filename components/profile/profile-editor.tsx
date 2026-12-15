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
};

const avatarOutputSize = 512;
const avatarQuality = 0.86;
const allowedAvatarTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image illisible"));
    image.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Compression impossible"));
          return;
        }
        resolve(blob);
      },
      "image/webp",
      avatarQuality
    );
  });
}

async function optimizeAvatarFile(file: File) {
  if (!allowedAvatarTypes.has(file.type)) {
    throw new Error("Choisissez une image PNG, JPG ou WebP.");
  }

  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(sourceUrl);
    const canvas = document.createElement("canvas");
    canvas.width = avatarOutputSize;
    canvas.height = avatarOutputSize;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Optimisation impossible sur cet appareil.");
    }

    const cropSize = Math.min(image.naturalWidth, image.naturalHeight);
    const sourceX = Math.max(0, (image.naturalWidth - cropSize) / 2);
    const sourceY = Math.max(0, (image.naturalHeight - cropSize) / 2);
    context.fillStyle = "#001736";
    context.fillRect(0, 0, avatarOutputSize, avatarOutputSize);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, sourceX, sourceY, cropSize, cropSize, 0, 0, avatarOutputSize, avatarOutputSize);

    const blob = await canvasToBlob(canvas);
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "avatar"}-dtsc.webp`, {
      type: "image/webp",
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

export function ProfileEditor({ user, compact = false, locale = "fr" }: { user: ProfileData; compact?: boolean; locale?: string }) {
  const t = (fr: string, en: string) => locale === "en" ? en : fr;
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || "");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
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

  async function selectAvatarFile(file: File | null) {
    if (!file) {
      setSelectedFile(null);
      return;
    }

    try {
      const optimized = await optimizeAvatarFile(file);
      setSelectedFile(optimized);
      setMessage(t("Image optimisée", "Image optimized") + ": " + Math.round(optimized.size / 1024) + " KB.");
    } catch (error) {
      setSelectedFile(null);
      setMessage(locale === "en" ? "This image cannot be used. Choose a PNG, JPG or WebP." : error instanceof Error ? error.message : "Cette image ne peut pas être utilisée.");
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    if (busy.current || selectedFile) { if (selectedFile) setMessage(t("Envoyez d’abord la photo sélectionnée.", "Upload the selected photo first.")); return; }
    busy.current = true;
    setSaving(true);
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, publicProfileConsent: payload.publicProfileConsent === "on", ...(user.profileSharedFields ? { profileSharedFields: formData.getAll("sharedField") } : {}) }),
      });
      setMessage(response.ok ? t("Profil mis à jour.", "Profile updated.") : t("Impossible de mettre à jour le profil. Vérifiez les champs.", "Unable to update profile. Check the fields."));
      if (response.ok) { setEditorOpen(false); router.refresh(); }
    } catch {
      setMessage(t("Erreur réseau. Vos modifications sont conservées.", "Network error. Your changes are retained."));
    } finally { busy.current = false; setSaving(false); }
  }

  async function uploadAvatar() {
    const file = selectedFile;
    if (!file) {
      setMessage("Sélectionnez une image de profil avant l'envoi.");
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
          <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-600">Profil public et professionnel</p>
          <h3 className="mt-1 text-xl font-black text-dtsc-ink">{user.name}</h3>
          <p className="mt-2 text-sm font-semibold text-dtsc-muted">{user.jobTitle || "Poste non renseigné"} · {user.companyName || "Entreprise non renseignée"}</p>
          <p className="mt-2 line-clamp-3 text-sm leading-6 text-dtsc-muted">{user.bio || "Complétez votre profil pour améliorer vos échanges, vos publications et votre présence dans DTSC Platform."}</p>
          <Button type="button" onClick={() => setEditorOpen(true)} className="mt-5 rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
            <Camera className="h-4 w-4" />
            Modifier le profil
          </Button>
        </div>
      </div>}

      <Dialog open={editorOpen} title={t("Modifier le profil", "Edit profile")} description={t("Mettez à jour votre identité professionnelle et votre photo.", "Update your professional identity and photo.")} onClose={() => { if (!busy.current) setEditorOpen(false); }} presentation="editor" mobileFullscreen className="max-w-3xl">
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
                      setMessage("L'image n'a pas pu être affichée. Sélectionnez une autre photo ou renvoyez-la.");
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
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(event) => selectAvatarFile(event.target.files?.[0] || null)}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => fileRef.current?.click()}
                className="mt-4 w-full rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft"
              >
                <FolderOpen className="h-4 w-4" />
                {t("Choisir une photo", "Choose photo")}
              </Button>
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
              <Input name="name" defaultValue={user.name} required />
            </FormField>
            <FormField label={t("Poste", "Job title")} hint={t("Votre fonction ou responsabilité principale.", "Your main job or responsibility.")}>
              <Input name="jobTitle" defaultValue={user.jobTitle || ""} placeholder={t("Ex. Responsable opérations", "E.g. Operations manager")} />
            </FormField>
            <FormField label={t("Entreprise", "Company")} hint={t("Organisation principale associée à votre profil.", "Main organization associated with your profile.")}>
              <Input name="companyName" defaultValue={user.companyName || ""} />
            </FormField>
            <FormField label={t("Téléphone", "Phone")} hint={t("Numéro utile pour les échanges autorisés et le support.", "Phone number for authorized exchanges and support.")}>
              <Input name="phone" defaultValue={user.phone || ""} />
            </FormField>
            <FormField label={t("Localisation", "Location")} hint={t("Ville et pays à afficher dans votre contexte professionnel.", "City and country for your professional profile.")}>
              <Input name="location" defaultValue={user.location || ""} placeholder={t("Ville, pays", "City, country")} />
            </FormField>
            <FormField label={t("Site ou portfolio", "Website or portfolio")} hint={t("Lien public vers votre site, portfolio ou profil professionnel.", "Public link to your website, portfolio or professional profile.")}>
              <Input name="website" defaultValue={user.website || ""} placeholder="https://..." />
            </FormField>
            <FormField label={t("Bio professionnelle", "Professional bio")} hint={t("Résumé court de votre rôle, vos responsabilités et votre expertise.", "Short summary of your role, responsibilities and expertise.")} className="sm:col-span-2">
              <textarea
                name="bio"
                defaultValue={user.bio || ""}
                placeholder={t("Résumé court de votre rôle, vos responsabilités et votre expertise.", "Short summary of your role, responsibilities and expertise.")}
                className="min-h-28 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm leading-7 text-dtsc-ink outline-none focus:border-cyan-400"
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
                const labels = { name: t("Nom", "Name"), avatar: t("Avatar", "Avatar"), cover: t("Couverture", "Cover"), jobTitle: t("Fonction déclarée", "Declared job title"), companyName: t("Entreprise déclarée", "Declared company"), bio: t("Biographie", "Biography"), location: t("Localisation", "Location"), website: t("Site web", "Website"), posts: t("Publications autorisées", "Authorized posts") };
                return <label key={field} className="flex min-h-11 items-center gap-3 text-sm text-dtsc-ink"><input type="checkbox" name="sharedField" value={field} defaultChecked={user.profileSharedFields?.includes(field)} className="size-4 accent-cyan-600"/>{labels[field]}</label>;
              })}
            </fieldset>}
            <Button type="submit" disabled={saving || uploading || Boolean(selectedFile)} className="sm:col-span-2">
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
