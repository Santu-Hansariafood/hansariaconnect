"use client";

import { useEffect, useMemo, useState } from "react";
import { FileText, LoaderCircle, Search, X } from "lucide-react";
import {
  getTemplateVariableNames,
  joinTemplateParts,
  renderMessageTemplate,
} from "@/lib/messageTemplates";
import {
  getLocalizedTemplateText,
  normalizeTemplateTranslations,
} from "@/lib/templateTranslations";

type ChatTemplate = {
  id: string;
  name: string;
  body: string;
  subject: string;
  header: string;
  footer: string;
  defaultLanguage: string;
  translations: Record<string, string>;
};

export default function ChatTemplatePicker({
  onClose,
  onApply,
}: {
  onClose: () => void;
  onApply: (text: string) => void;
}) {
  const [templates, setTemplates] = useState<ChatTemplate[]>([]);
  const [preferredLanguage, setPreferredLanguage] = useState("en");
  const [selectedId, setSelectedId] = useState("");
  const [language, setLanguage] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const loadTemplates = async () => {
      try {
        const response = await fetch("/api/messages/templates", {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(data?.error || "Could not load approved templates.");
        }
        setTemplates(Array.isArray(data?.templates) ? data.templates : []);
        setPreferredLanguage(
          typeof data?.preferredLanguage === "string"
            ? data.preferredLanguage
            : "en",
        );
      } catch (loadError: unknown) {
        if (controller.signal.aborted) return;
        console.error("[ChatTemplatePicker] Failed to load templates:", loadError);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load approved templates.",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void loadTemplates();
    return () => controller.abort();
  }, []);

  const filteredTemplates = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return normalizedQuery
      ? templates.filter((template) =>
          template.name.toLowerCase().includes(normalizedQuery),
        )
      : templates;
  }, [query, templates]);

  const selectedTemplate =
    templates.find((template) => template.id === selectedId) || null;
  const translations = normalizeTemplateTranslations(
    selectedTemplate?.translations,
  );
  const languages = selectedTemplate
    ? Array.from(
        new Set([
          selectedTemplate.defaultLanguage || "en",
          ...Object.keys(translations),
        ]),
      )
    : [];
  const activeLanguage = languages.includes(language)
    ? language
    : languages.includes(preferredLanguage)
      ? preferredLanguage
      : languages[0] || "en";
  const header = selectedTemplate
    ? selectedTemplate.subject || selectedTemplate.header
    : "";
  const body = selectedTemplate
    ? getLocalizedTemplateText(
        selectedTemplate.body,
        translations,
        activeLanguage,
      )
    : "";
  const templateText = joinTemplateParts(
    header,
    body,
    selectedTemplate?.footer,
  );
  const variableNames = getTemplateVariableNames(templateText);
  const completeValues = Object.fromEntries(
    Object.entries(values).filter(([, value]) => value.trim().length > 0),
  );
  const rendered = renderMessageTemplate(templateText, completeValues);

  const selectTemplate = (template: ChatTemplate) => {
    setSelectedId(template.id);
    const availableLanguages = [
      template.defaultLanguage || "en",
      ...Object.keys(normalizeTemplateTranslations(template.translations)),
    ];
    setLanguage(
      availableLanguages.includes(preferredLanguage)
        ? preferredLanguage
        : availableLanguages[0] || "en",
    );
    setValues({});
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-template-picker-title"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:rounded-2xl"
      >
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700 sm:px-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
            <FileText className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="chat-template-picker-title"
              className="font-semibold text-slate-900 dark:text-slate-100"
            >
              Message templates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Approved templates from your workspace
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close templates"
            className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 overflow-y-auto sm:grid-cols-[minmax(190px,0.8fr)_minmax(0,1.2fr)] sm:overflow-hidden">
          <div className="flex min-h-0 flex-col border-b border-slate-200 dark:border-slate-700 sm:border-b-0 sm:border-r">
            <label className="relative m-3">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search templates"
                placeholder="Search templates"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
            <div className="max-h-44 space-y-1 overflow-y-auto px-2 pb-2 sm:max-h-none sm:flex-1">
              {loading ? (
                <div className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500">
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  Loading templates...
                </div>
              ) : error ? (
                <p className="p-4 text-sm text-red-600 dark:text-red-300" role="alert">
                  {error}
                </p>
              ) : filteredTemplates.length ? (
                filteredTemplates.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => selectTemplate(template)}
                    aria-pressed={selectedId === template.id}
                    className={`w-full rounded-xl px-3 py-2.5 text-left text-sm transition ${
                      selectedId === template.id
                        ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-100 dark:ring-emerald-800"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="block truncate font-semibold">
                      {template.name}
                    </span>
                    <span className="mt-1 block truncate text-xs opacity-70">
                      {template.body}
                    </span>
                  </button>
                ))
              ) : (
                <p className="p-4 text-center text-sm text-slate-500 dark:text-slate-400">
                  {templates.length
                    ? "No templates match your search."
                    : "No approved templates are available in this workspace."}
                </p>
              )}
            </div>
          </div>

          <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
            {selectedTemplate ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                      {selectedTemplate.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Fill the placeholders, then review the message in the composer.
                    </p>
                  </div>
                  {languages.length > 1 && (
                    <label className="grid gap-1 text-xs text-slate-500">
                      Language
                      <select
                        value={activeLanguage}
                        onChange={(event) => setLanguage(event.target.value)}
                        className="max-w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {languages.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {variableNames.length > 0 && (
                  <div className="grid gap-3">
                    {variableNames.map((name) => (
                      <label
                        key={name}
                        className="grid gap-1 text-sm font-medium text-slate-700 dark:text-slate-200"
                      >
                        {name}
                        <input
                          value={values[name] || ""}
                          onChange={(event) =>
                            setValues((current) => ({
                              ...current,
                              [name]: event.target.value,
                            }))
                          }
                          placeholder={`Enter ${name}`}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </label>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Message preview
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-slate-100">
                    {rendered.text || "This template has no message text."}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={rendered.missingVariables.length > 0 || !rendered.text.trim()}
                  onClick={() => onApply(rendered.text)}
                  className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add to message
                </button>
              </div>
            ) : (
              <div className="flex h-full min-h-36 flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
                <FileText className="mb-2 h-8 w-8 opacity-50" />
                <p className="text-sm">Choose a template to preview it.</p>
              </div>
            )}
          </div>
        </div>
        <p className="border-t border-slate-200 px-4 py-2 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Templates are inserted as in-app chat text. Carrier SMS remains available through the authorized API integration.
        </p>
      </section>
    </div>
  );
}
