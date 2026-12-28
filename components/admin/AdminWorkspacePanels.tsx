"use client";

import { useState, type FormEvent, type SetStateAction } from "react";
import { getTemplateVariableNames } from "@/lib/messageTemplates";
import type { TemplateActionButton } from "@/lib/templateActionButtons";
import { adminFieldClass } from "@/components/admin/adminConstants";
import TemplateActionButtonsEditor from "@/components/admin/TemplateActionButtonsEditor";
import TemplateApiIntegrationExample from "@/components/admin/TemplateApiIntegrationExample";
import WhatsAppTemplateBuilder from "@/components/admin/application-connection/WhatsAppTemplateBuilder";

export interface AdminMessageTemplate {
  _id: string;
  adminId: string;
  name: string;
  body: string;
  subject?: string;
  header?: string;
  footer?: string;
  defaultLanguage?: string;
  folder?: string;
  translations?: Record<string, string>;
  buttons?: TemplateActionButton[];
  ownerUserId?: string;
}

export function AccountRegistrationPanel({
  onRegisterSingleAccount,
  onRegisterMultipleAccounts,
}: {
  onRegisterSingleAccount: () => void;
  onRegisterMultipleAccounts: () => void;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-gray-800 dark:text-slate-100">
        Register chat accounts
      </h2>
      <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
        Register one account directly or import multiple accounts with the
        admin Excel template.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          onClick={onRegisterSingleAccount}
          className="rounded-xl border border-emerald-700 px-5 py-3 font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-900/30"
        >
          Register single account
        </button>
        <button
          onClick={onRegisterMultipleAccounts}
          className="rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700"
        >
          Register multiple accounts
        </button>
      </div>
    </div>
  );
}

interface AdminTemplatesPanelProps {
  isPlatformAdmin: boolean;
  admins: { _id: string; userId: string; isSuperAdmin: boolean }[];
  currentAdminUserId: string;
  ownerAdminId: string;
  setOwnerAdminId: (value: SetStateAction<string>) => void;
  templates: AdminMessageTemplate[];
  templateName: string;
  setTemplateName: (value: SetStateAction<string>) => void;
  templateBody: string;
  setTemplateBody: (value: SetStateAction<string>) => void;
  templateHeader: string;
  setTemplateHeader: (value: SetStateAction<string>) => void;
  templateButtons: TemplateActionButton[];
  setTemplateButtons: (value: SetStateAction<TemplateActionButton[]>) => void;
  editingTemplateId: string | null;
  editingTemplateName: string;
  setEditingTemplateName: (value: SetStateAction<string>) => void;
  editingTemplateBody: string;
  setEditingTemplateBody: (value: SetStateAction<string>) => void;
  editingTemplateHeader: string;
  setEditingTemplateHeader: (value: SetStateAction<string>) => void;
  editingTemplateButtons: TemplateActionButton[];
  setEditingTemplateButtons: (
    value: SetStateAction<TemplateActionButton[]>,
  ) => void;
  folder: string;
  setFolder: (value: SetStateAction<string>) => void;
  defaultLanguage: string;
  setDefaultLanguage: (value: SetStateAction<string>) => void;
  translations: Record<string, string>;
  setTranslations: (value: SetStateAction<Record<string, string>>) => void;
  newTranslationLanguage: string;
  setNewTranslationLanguage: (value: SetStateAction<string>) => void;
  onAddTranslation: () => void;
  editingFolder: string;
  setEditingFolder: (value: SetStateAction<string>) => void;
  editingDefaultLanguage: string;
  setEditingDefaultLanguage: (value: SetStateAction<string>) => void;
  editingTranslations: Record<string, string>;
  setEditingTranslations: (
    value: SetStateAction<Record<string, string>>,
  ) => void;
  isSaving: boolean;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onEdit: (template: AdminMessageTemplate) => void;
  onCancelEdit: () => void;
  onUpdate: (event: FormEvent<HTMLFormElement>) => void;
  onDelete: (id: string) => void;
}

export function AdminTemplatesPanel({
  isPlatformAdmin,
  admins,
  currentAdminUserId,
  ownerAdminId,
  setOwnerAdminId,
  templates,
  templateName,
  setTemplateName,
  templateBody,
  setTemplateBody,
  templateHeader,
  setTemplateHeader,
  templateButtons,
  setTemplateButtons,
  editingTemplateId,
  editingTemplateName,
  setEditingTemplateName,
  editingTemplateBody,
  setEditingTemplateBody,
  editingTemplateHeader,
  setEditingTemplateHeader,
  editingTemplateButtons,
  setEditingTemplateButtons,
  folder,
  setFolder,
  defaultLanguage,
  setDefaultLanguage,
  translations,
  setTranslations,
  newTranslationLanguage,
  setNewTranslationLanguage,
  onAddTranslation,
  editingFolder,
  setEditingFolder,
  editingDefaultLanguage,
  setEditingDefaultLanguage,
  editingTranslations,
  setEditingTranslations,
  isSaving,
  onCreate,
  onEdit,
  onCancelEdit,
  onUpdate,
  onDelete,
}: AdminTemplatesPanelProps) {
  const templateVariableNames = getTemplateVariableNames(
    [templateHeader, templateBody].filter(Boolean).join("\n"),
  );
  const [selectedFolder, setSelectedFolder] = useState("All folders");
  const folders = Array.from(
    new Set(templates.map((template) => template.folder || "General")),
  ).sort();
  const visibleTemplates =
    selectedFolder === "All folders"
      ? templates
      : templates.filter(
          (template) => (template.folder || "General") === selectedFolder,
        );

  return (
    <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
      <form
        onSubmit={onCreate}
        className={`rounded-2xl border bg-white p-6 shadow-sm dark:bg-slate-900 ${
          isPlatformAdmin ? "border-indigo-200 dark:border-indigo-800" : "border-gray-200 dark:border-slate-700"
        }`}
      >
        <p
          className={`text-xs font-bold uppercase tracking-[0.16em] ${
            isPlatformAdmin
              ? "text-indigo-700 dark:text-indigo-300"
              : "text-emerald-800 dark:text-emerald-300"
          }`}
        >
          {isPlatformAdmin ? "Super Admin workspace" : "Admin workspace"}
        </p>
        <h2 className="mt-2 text-lg font-semibold text-gray-800 dark:text-slate-100">
          Create a message template
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
          {isPlatformAdmin
            ? "Super admins can manage templates across admin workspaces."
            : "Templates created here belong only to this admin account."}
        </p>
        {isPlatformAdmin && (
          <label className="mt-4 block text-sm font-medium text-gray-700 dark:text-slate-200">
            Create template for
            <select
              value={ownerAdminId}
              onChange={(event) => setOwnerAdminId(event.target.value)}
              className={`mt-1 ${adminFieldClass}`}
            >
              <option value="">Your Super Admin workspace</option>
              {admins
                .filter((admin) => admin.userId !== currentAdminUserId)
                .map((admin) => (
                  <option key={admin._id} value={admin._id}>
                    {admin.userId} workspace
                  </option>
                ))}
            </select>
          </label>
        )}
        <input
          id="template-name"
          value={templateName}
          onChange={(event) => setTemplateName(event.target.value)}
          placeholder="Template name"
          maxLength={100}
          className={`mt-4 ${adminFieldClass}`}
          required
        />
        <input
          value={folder}
          onChange={(event) => setFolder(event.target.value)}
          placeholder="Folder (for example: Orders)"
          maxLength={80}
          className={`mt-3 ${adminFieldClass}`}
          aria-label="Template folder"
          required
        />
        <label
          htmlFor="template-default-language"
          className="mt-3 block text-sm font-medium text-slate-700 dark:text-slate-200"
        >
          Default language code
        </label>
        <input
          id="template-default-language"
          value={defaultLanguage}
          onChange={(event) =>
            setDefaultLanguage(event.target.value.toLowerCase())
          }
          maxLength={35}
          pattern="[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*"
          className={`mt-1 ${adminFieldClass}`}
          placeholder="en"
          required
        />
        <label className="mt-3 block text-sm font-medium text-slate-700">
          Body
          <textarea
            value={templateBody}
            onChange={(event) => setTemplateBody(event.target.value)}
            placeholder="Hello {{name}}, your update is ready."
            rows={6}
            maxLength={2000}
            className={`mt-1 ${adminFieldClass}`}
            required
          />
        </label>
        <label className="mt-3 block text-sm font-medium text-slate-700">
          Subject (optional)
          <textarea
            value={templateHeader}
            onChange={(event) => setTemplateHeader(event.target.value)}
            placeholder="Add an email-style subject (optional)"
            rows={2}
            maxLength={2000}
            className={`mt-1 ${adminFieldClass}`}
          />
        </label>
        <TemplateActionButtonsEditor
          value={templateButtons}
          onChange={setTemplateButtons}
          idPrefix="create-template"
        />
        <div className="mt-4 space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Translations (language codes such as hi, bn, fr)
          </p>
          <div className="flex gap-2">
            <input
              value={newTranslationLanguage}
              onChange={(event) =>
                setNewTranslationLanguage(event.target.value.toLowerCase())
              }
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
              maxLength={35}
              pattern="[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*"
              placeholder="hi"
              aria-label="Language to add"
            />
            <button
              type="button"
              onClick={onAddTranslation}
              disabled={
                !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(
                  newTranslationLanguage,
                ) || Object.hasOwn(translations, newTranslationLanguage)
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-slate-700"
            >
              Add language
            </button>
          </div>
          {Object.entries(translations).map(([language, text]) => (
            <div key={language}>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor={`template-${language}`}
                  className="text-xs font-semibold uppercase text-slate-600 dark:text-slate-400"
                >
                  {language}
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setTranslations((previous) => {
                      const next = { ...previous };
                      delete next[language];
                      return next;
                    })
                  }
                  className="text-xs text-rose-700 dark:text-rose-300"
                >
                  Remove
                </button>
              </div>
              <textarea
                id={`template-${language}`}
                value={text}
                onChange={(event) =>
                  setTranslations((previous) => ({
                    ...previous,
                    [language]: event.target.value,
                  }))
                }
                maxLength={2000}
                rows={3}
                className={adminFieldClass}
                placeholder={`Translated message (${language})`}
              />
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
          Placeholders such as {"{{name}}"} and {"{{orderId}}"} are saved as
          written, then filled from the variables you pass to the API. The saved
          template text is not modified.
        </p>
        <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">
          Template names are unique within each admin account. Regular admins
          can only see their own templates.
        </p>
        {templateVariableNames.length > 0 && (
          <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            Required variables: {templateVariableNames.join(", ")}
          </p>
        )}
        <button
          type="submit"
          disabled={isSaving}
          className={`mt-4 rounded-xl px-5 py-3 font-semibold text-white disabled:opacity-60 ${
            isPlatformAdmin
              ? "bg-indigo-700 hover:bg-indigo-800"
              : "bg-emerald-700 hover:bg-emerald-800"
          }`}
        >
          {isSaving ? "Saving..." : "Save template"}
        </button>
      </form>

      <div className="space-y-3">
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
          Template folder
          <select
            value={selectedFolder}
            onChange={(event) => setSelectedFolder(event.target.value)}
            className={`mt-1 ${adminFieldClass}`}
          >
            <option>All folders</option>
            {folders.map((folderName) => (
              <option key={folderName}>{folderName}</option>
            ))}
          </select>
        </label>
        {visibleTemplates.map((template) => {
          const variableNames = getTemplateVariableNames(
            [
              template.subject || template.header,
              template.body,
              template.footer,
            ]
              .filter(Boolean)
              .join("\n"),
          );
          const isEditing = editingTemplateId === template._id;

          return (
            <div
              key={template._id}
              className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-gray-800 dark:text-slate-100">
                    {template.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Folder: {template.folder || "General"}
                  </p>
                  {isPlatformAdmin && template.ownerUserId && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Owner: {template.ownerUserId}
                    </p>
                  )}
                </div>
                <div className="flex gap-3">
                  {!isEditing && (
                    <button
                      onClick={() => onEdit(template)}
                      className="text-sm font-medium text-indigo-700 dark:text-indigo-300"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    onClick={() => onDelete(template._id)}
                    className="text-sm text-red-600 dark:text-red-400"
                  >
                    Delete
                  </button>
                </div>
              </div>
              {isEditing ? (
                <form onSubmit={onUpdate} className="mt-3 space-y-3">
                  <input
                    value={editingTemplateName}
                    onChange={(event) =>
                      setEditingTemplateName(event.target.value)
                    }
                    maxLength={100}
                    className={adminFieldClass}
                    aria-label="Template name"
                    required
                  />
                  <input
                    value={editingFolder}
                    onChange={(event) => setEditingFolder(event.target.value)}
                    maxLength={80}
                    className={adminFieldClass}
                    aria-label="Template folder"
                    required
                  />
                  <label
                    htmlFor={`edit-default-language-${template._id}`}
                    className="block text-sm font-medium text-slate-700"
                  >
                    Default language code
                  </label>
                  <input
                    id={`edit-default-language-${template._id}`}
                    value={editingDefaultLanguage}
                    onChange={(event) =>
                      setEditingDefaultLanguage(
                        event.target.value.toLowerCase(),
                      )
                    }
                    maxLength={35}
                    pattern="[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*"
                    className={adminFieldClass}
                    required
                  />
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                    Body
                    <textarea
                      value={editingTemplateBody}
                      onChange={(event) =>
                        setEditingTemplateBody(event.target.value)
                      }
                      maxLength={2000}
                      rows={5}
                      className={`mt-1 ${adminFieldClass}`}
                      required
                    />
                  </label>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                    Subject (optional)
                    <textarea
                      value={editingTemplateHeader}
                      onChange={(event) =>
                        setEditingTemplateHeader(event.target.value)
                      }
                      maxLength={2000}
                      rows={2}
                      className={`mt-1 ${adminFieldClass}`}
                    />
                  </label>
                  <TemplateActionButtonsEditor
                    value={editingTemplateButtons}
                    onChange={setEditingTemplateButtons}
                    idPrefix={`edit-template-${template._id}`}
                  />
                  <div className="flex gap-2">
                    <input
                      value={newTranslationLanguage}
                      onChange={(event) =>
                        setNewTranslationLanguage(
                          event.target.value.toLowerCase(),
                        )
                      }
                      maxLength={35}
                      pattern="[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
                      placeholder="New language code"
                      aria-label="New translation language"
                    />
                    <button
                      type="button"
                      disabled={
                        !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(
                          newTranslationLanguage,
                        ) ||
                        Object.hasOwn(
                          editingTranslations,
                          newTranslationLanguage,
                        )
                      }
                      onClick={() =>
                        setEditingTranslations((previous) => ({
                          ...previous,
                          [newTranslationLanguage]: "",
                        }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700"
                    >
                      Add language
                    </button>
                  </div>
                  {Object.entries(editingTranslations).map(
                    ([language, text]) => (
                      <div key={language}>
                        <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase text-slate-600 dark:text-slate-400">
                          <label
                            htmlFor={`edit-template-${template._id}-${language}`}
                          >
                            {language}
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTranslations((previous) => {
                                const next = { ...previous };
                                delete next[language];
                                return next;
                              })
                            }
                            className="ml-2 font-normal text-rose-700 dark:text-rose-300"
                          >
                            Remove
                          </button>
                        </div>
                        <textarea
                          id={`edit-template-${template._id}-${language}`}
                          value={text}
                          onChange={(event) =>
                            setEditingTranslations((previous) => ({
                              ...previous,
                              [language]: event.target.value,
                            }))
                          }
                          maxLength={2000}
                          rows={3}
                          className={adminFieldClass}
                        />
                      </div>
                    ),
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={onCancelEdit}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {isSaving ? "Saving..." : "Save changes"}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="mt-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Default ({template.defaultLanguage || "en"})
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600 dark:text-slate-400">
                    {(template.subject || template.header) &&
                      `${template.subject || template.header}\n`}
                    {template.body}
                    {template.footer && `\n${template.footer}`}
                  </p>
                </>
              )}
              {Object.entries(template.translations || {}).map(
                ([language, translation]) => (
                  <details
                    key={language}
                    className="mt-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800"
                  >
                    <summary className="cursor-pointer text-xs font-semibold uppercase text-slate-600 dark:text-slate-400">
                      Translation: {language}
                    </summary>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
                      {translation}
                    </p>
                  </details>
                ),
              )}
              {variableNames.length > 0 ? (
                <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {variableNames.length} variable
                  {variableNames.length === 1 ? "" : "s"}:{" "}
                  {variableNames.join(", ")}
                </p>
              ) : (
                <p className="mt-2 text-xs text-gray-500 dark:text-slate-400">0 variables</p>
              )}
              <p className="mt-3 break-all text-xs text-gray-500 dark:text-slate-400">
                Template ID: <code>{template._id}</code>
              </p>
              <TemplateApiIntegrationExample
                template={template}
                isPlatformAdmin={isPlatformAdmin}
              />
            </div>
          );
        })}
        {!visibleTemplates.length && (
          <div className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-gray-500 dark:border-slate-700 dark:text-slate-400">
            No templates yet.
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminProfilePanel({
  adminId,
  userId,
  email,
  setEmail,
  companyName,
  setCompanyName,
  companyDomain,
  setCompanyDomain,
  smsContactNumber,
  setSmsContactNumber,
  companyVerificationRequested,
  isCompanyVerified,
  templates,
  isPlatformAdmin,
  onCreateTemplate,
  password,
  setPassword,
  isSaving,
  onSave,
}: {
  adminId: string;
  userId: string;
  email: string;
  setEmail: (value: SetStateAction<string>) => void;
  companyName: string;
  setCompanyName: (value: SetStateAction<string>) => void;
  companyDomain: string;
  setCompanyDomain: (value: SetStateAction<string>) => void;
  smsContactNumber: string;
  setSmsContactNumber: (value: SetStateAction<string>) => void;
  companyVerificationRequested: boolean;
  isCompanyVerified: boolean;
  templates: AdminMessageTemplate[];
  isPlatformAdmin: boolean;
  onCreateTemplate: () => void;
  password: string;
  setPassword: (value: SetStateAction<string>) => void;
  isSaving: boolean;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="space-y-6">
      <form
        onSubmit={onSave}
        className="max-w-xl rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900"
      >
        <h2 className="text-lg font-semibold text-gray-800 dark:text-slate-100">Admin profile</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">Signed in as {userId}</p>
        <p className="mt-2 break-all text-sm text-gray-600 dark:text-slate-400">
          Admin ID: <code>{adminId}</code>
        </p>
      <label
        htmlFor="admin-profile-email"
        className="mt-5 block text-sm font-medium text-gray-700 dark:text-slate-200"
      >
        Email
      </label>
      <input
        id="admin-profile-email"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        className={`mt-1 ${adminFieldClass}`}
        required
      />
      <label
        htmlFor="admin-company-name"
        className="mt-5 block text-sm font-medium text-gray-700 dark:text-slate-200"
      >
        Company display name
      </label>
      <input
        id="admin-company-name"
        value={companyName}
        onChange={(event) => setCompanyName(event.target.value)}
        maxLength={100}
        className={adminFieldClass}
        placeholder="Registered company name"
      />
      <label
        htmlFor="admin-company-domain"
        className="mt-4 block text-sm font-medium text-gray-700 dark:text-slate-200"
      >
        Company website domain
      </label>
      <input
        id="admin-company-domain"
        value={companyDomain}
        onChange={(event) => setCompanyDomain(event.target.value)}
        maxLength={253}
        className={adminFieldClass}
        placeholder="example.com"
      />
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Save your company name and domain to request super-admin verification.
        Only approved businesses show a verified badge to chat recipients.
      </p>
      <label
        htmlFor="admin-sms-contact-number"
        className="mt-5 block text-sm font-medium text-gray-700 dark:text-slate-200"
      >
        Device SMS invitation number
      </label>
      <input
        id="admin-sms-contact-number"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={smsContactNumber}
        onChange={(event) => setSmsContactNumber(event.target.value)}
        maxLength={14}
        className={`mt-1 ${adminFieldClass}`}
        placeholder="10-digit mobile number"
      />
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        This number is included in device-SMS invitations opened from Contacts.
        Leave blank to use the inviter&apos;s account number. Replies stay in the
        device messaging app and are not added to the HansariaConnect inbox.
      </p>
      <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
        Verification:{" "}
        {isCompanyVerified
          ? "Approved"
          : companyVerificationRequested
            ? "Pending review"
            : "Not verified"}
      </p>
      <label
        htmlFor="admin-profile-password"
        className="mt-4 block text-sm font-medium text-gray-700 dark:text-slate-200"
      >
        New password
      </label>
      <input
        id="admin-profile-password"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Leave blank to keep current password"
        className={`mt-1 ${adminFieldClass}`}
      />
        <button
          type="submit"
          disabled={isSaving}
          className="mt-5 rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-60"
        >
          {isSaving ? "Saving..." : "Save Profile"}
        </button>
      </form>
      <section>
        <div className="mb-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Send with HFConnect Template
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">
            Profile ID and Template ID come from this profile and your selected
            template. Paste a send-enabled API key, choose a sender account
            unless the key is already bound to one, and enter registered
            recipient accounts. Send one message or queue a bulk chat batch.
            HFConnect stores the resulting chat message/job and returns JSON
            to the calling app. The delivery is in-app chat, not carrier SMS.
          </p>
        </div>
      <WhatsAppTemplateBuilder
        adminId={adminId}
        templates={templates}
        isPlatformAdmin={isPlatformAdmin}
        onCreateTemplate={onCreateTemplate}
      />
      </section>
    </div>
  );
}
