"use client";

import { useState } from "react";
import { adminFieldClass } from "@/components/admin/adminConstants";
import type { TemplateActionButton } from "@/lib/templateActionButtons";
import {
  serializeTemplateContentBlocks,
  type TemplateContentBlock,
} from "@/lib/templateContentBlocks";

type Props = {
  value: TemplateContentBlock[];
  onChange: (blocks: TemplateContentBlock[]) => void;
};

const buttonTypes: TemplateActionButton["type"][] = [
  "call",
  "reply",
  "confirm",
];

const createId = () => `block-${crypto.randomUUID()}`;

const createButton = (type: TemplateActionButton["type"]): TemplateActionButton => {
  if (type === "call") {
    return { type, label: "Call us", phoneNumber: "" };
  }
  if (type === "reply") {
    return { type, label: "Reply", replyText: "" };
  }
  return { type, label: "Confirm", replyText: "Confirmed" };
};

const updateButton = (
  button: TemplateActionButton,
  updates: { label?: string; phoneNumber?: string; replyText?: string },
): TemplateActionButton => {
  if (button.type === "call") {
    return {
      type: "call",
      label: updates.label ?? button.label,
      phoneNumber: updates.phoneNumber ?? button.phoneNumber,
    };
  }
  if (button.type === "reply") {
    return {
      type: "reply",
      label: updates.label ?? button.label,
      replyText: updates.replyText ?? button.replyText,
    };
  }
  return {
    type: "confirm",
    label: updates.label ?? button.label,
    replyText: updates.replyText ?? button.replyText,
  };
};

export default function TemplateContentBlocksEditor({ value, onChange }: Props) {
  const [nextType, setNextType] = useState<
    TemplateContentBlock["type"]
  >("heading");
  const usedButtonTypes = value.flatMap((block) =>
    block.type === "button" ? [block.button.type] : [],
  );
  const availableButtonTypes = buttonTypes.filter(
    (type) => !usedButtonTypes.includes(type),
  );
  const canAdd =
    value.length < 30 &&
    (nextType !== "button" || availableButtonTypes.length > 0);
  const preview = serializeTemplateContentBlocks(value);

  const updateBlock = (index: number, block: TemplateContentBlock) => {
    onChange(value.map((current, currentIndex) =>
      currentIndex === index ? block : current,
    ));
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= value.length) return;
    const next = [...value];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    onChange(next);
  };

  const addBlock = () => {
    if (!canAdd) return;
    const id = createId();
    const nextButtonType = availableButtonTypes[0] || "reply";
    const block: TemplateContentBlock =
      nextType === "heading" || nextType === "paragraph"
        ? { id, type: nextType, text: "" }
        : nextType === "input"
          ? {
              id,
              type: "input",
              label: "",
              variable: "",
              placeholder: "",
            }
          : {
              id,
              type: "button",
              button: createButton(nextButtonType),
            };
    onChange([...value, block]);
  };

  return (
    <fieldset className="mt-4 space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <legend className="px-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
        Template content blocks
      </legend>
      <p className="text-xs leading-5 text-slate-600 dark:text-slate-400">
        Arrange headings, paragraphs, variable inputs, and recipient action
        buttons in one editor. Text blocks keep their order in the message;
        input blocks render as labeled variables, for example{" "}
        <code>Rate: {"{{rate}}"}</code>. Action buttons remain interactive in
        chat.
      </p>

      {value.map((block, index) => (
        <section
          key={block.id}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold capitalize text-slate-800 dark:text-slate-100">
              {block.type === "input"
                ? "Variable input"
                : block.type === "button"
                  ? `${block.button.type} button`
                  : block.type}
            </h4>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => moveBlock(index, -1)}
                disabled={index === 0}
                className="text-xs font-medium text-slate-700 disabled:opacity-40 dark:text-slate-200"
                aria-label={`Move block ${index + 1} up`}
              >
                Move up
              </button>
              <button
                type="button"
                onClick={() => moveBlock(index, 1)}
                disabled={index === value.length - 1}
                className="text-xs font-medium text-slate-700 disabled:opacity-40 dark:text-slate-200"
                aria-label={`Move block ${index + 1} down`}
              >
                Move down
              </button>
              <button
                type="button"
                onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
                className="text-xs font-medium text-rose-700 dark:text-rose-300"
              >
                Remove
              </button>
            </div>
          </div>

          {(block.type === "heading" || block.type === "paragraph") && (
            <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
              {block.type === "heading" ? "Heading text" : "Paragraph text"}
              {block.type === "heading" ? (
                <input
                  value={block.text}
                  onChange={(event) =>
                    updateBlock(index, { ...block, text: event.target.value })
                  }
                  maxLength={2000}
                  className={adminFieldClass}
                  required
                />
              ) : (
                <textarea
                  value={block.text}
                  onChange={(event) =>
                    updateBlock(index, { ...block, text: event.target.value })
                  }
                  maxLength={2000}
                  rows={3}
                  className={adminFieldClass}
                  required
                />
              )}
            </label>
          )}

          {block.type === "input" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                Label
                <input
                  value={block.label}
                  onChange={(event) =>
                    updateBlock(index, { ...block, label: event.target.value })
                  }
                  maxLength={100}
                  className={adminFieldClass}
                  placeholder="Rate"
                  required
                />
              </label>
              <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                Variable name
                <input
                  value={block.variable}
                  onChange={(event) =>
                    updateBlock(index, {
                      ...block,
                      variable: event.target.value.replace(/[^a-zA-Z0-9_]/g, ""),
                    })
                  }
                  maxLength={100}
                  pattern="[a-zA-Z0-9_]+"
                  className={adminFieldClass}
                  placeholder="rate"
                  required
                />
              </label>
              <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 sm:col-span-2">
                Example value (optional)
                <input
                  value={block.placeholder || ""}
                  onChange={(event) =>
                    updateBlock(index, {
                      ...block,
                      placeholder: event.target.value,
                    })
                  }
                  maxLength={120}
                  className={adminFieldClass}
                  placeholder="2350"
                />
              </label>
            </div>
          )}

          {block.type === "button" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                Action
                <select
                  value={block.button.type}
                  onChange={(event) => {
                    const type = event.target.value as TemplateActionButton["type"];
                    updateBlock(index, {
                      ...block,
                      button: createButton(type),
                    });
                  }}
                  className={adminFieldClass}
                >
                  {buttonTypes
                    .filter(
                      (type) =>
                        type === block.button.type ||
                        !usedButtonTypes.includes(type),
                    )
                    .map((type) => (
                      <option key={type} value={type}>
                        {type === "call"
                          ? "Call"
                          : type === "reply"
                            ? "Reply"
                            : "Confirm"}
                      </option>
                    ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                Button label
                <input
                  value={block.button.label}
                  onChange={(event) =>
                    updateBlock(index, {
                      ...block,
                      button: updateButton(block.button, {
                        label: event.target.value,
                      }),
                    })
                  }
                  maxLength={30}
                  className={adminFieldClass}
                  required
                />
              </label>
              {block.button.type === "call" && (
                <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 sm:col-span-2">
                  Phone number (include country code)
                  <input
                    type="tel"
                    value={block.button.phoneNumber}
                    onChange={(event) =>
                      updateBlock(index, {
                        ...block,
                        button: updateButton(block.button, {
                          phoneNumber: event.target.value,
                        }),
                      })
                    }
                    pattern="^\+[1-9][0-9]{7,14}$"
                    placeholder="+14155550123"
                    className={adminFieldClass}
                    required
                  />
                </label>
              )}
              {(block.button.type === "reply" ||
                block.button.type === "confirm") && (
                <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 sm:col-span-2">
                  {block.button.type === "confirm"
                    ? "Confirmation reply"
                    : "Starter reply text"}
                  <input
                    value={block.button.replyText || ""}
                    onChange={(event) =>
                      updateBlock(index, {
                        ...block,
                        button: updateButton(block.button, {
                          replyText: event.target.value,
                        }),
                      })
                    }
                    maxLength={500}
                    className={adminFieldClass}
                    required={block.button.type === "confirm"}
                  />
                </label>
              )}
            </div>
          )}
        </section>
      ))}

      {value.length < 30 && (
        <div className="flex gap-2">
          <select
            value={nextType}
            onChange={(event) =>
              setNextType(event.target.value as TemplateContentBlock["type"])
            }
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            aria-label="Block type to add"
          >
            <option value="heading">Heading</option>
            <option value="paragraph">Paragraph</option>
            <option value="input">Variable input</option>
            <option value="button" disabled={!availableButtonTypes.length}>
              Action button
            </option>
          </select>
          <button
            type="button"
            onClick={addBlock}
            disabled={!canAdd}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-slate-700"
          >
            Add block
          </button>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
        <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
          Message preview
        </p>
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">
          {preview.body || "Add a heading, paragraph, or variable input."}
        </p>
        {preview.buttons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {preview.buttons.map((button) => (
              <span
                key={`${button.type}-${button.label}`}
                className="rounded-full border border-emerald-300 px-3 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-700 dark:text-emerald-200"
              >
                {button.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </fieldset>
  );
}
