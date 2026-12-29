import { z } from "zod";
import {
  templateActionButtonSchema,
  templateActionButtonsSchema,
  type TemplateActionButton,
} from "@/lib/templateActionButtons";

const blockIdSchema = z.string().trim().min(1).max(100);

export const templateContentBlockSchema = z.discriminatedUnion("type", [
  z.object({
    id: blockIdSchema,
    type: z.literal("heading"),
    text: z.string().trim().min(1).max(2000),
  }),
  z.object({
    id: blockIdSchema,
    type: z.literal("paragraph"),
    text: z.string().trim().min(1).max(2000),
  }),
  z.object({
    id: blockIdSchema,
    type: z.literal("input"),
    label: z.string().trim().min(1).max(100),
    variable: z.string().trim().regex(/^[a-zA-Z0-9_]+$/).max(100),
    placeholder: z.string().max(120).optional(),
  }),
  z.object({
    id: blockIdSchema,
    type: z.literal("button"),
    button: templateActionButtonSchema,
  }),
]);

export const templateContentBlocksSchema = z
  .array(templateContentBlockSchema)
  .max(30)
  .superRefine((blocks, context) => {
    const ids = new Set<string>();
    const buttons = blocks.flatMap((block) =>
      block.type === "button" ? [block.button] : [],
    );

    blocks.forEach((block, index) => {
      if (ids.has(block.id)) {
        context.addIssue({
          code: "custom",
          message: "Template block IDs must be unique",
          path: [index, "id"],
        });
      }
      ids.add(block.id);
    });

    const parsedButtons = templateActionButtonsSchema.safeParse(buttons);
    if (!parsedButtons.success) {
      context.addIssue({
        code: "custom",
        message: parsedButtons.error.issues[0]?.message || "Invalid template buttons",
        path: ["buttons"],
      });
    }
  });

export type TemplateContentBlock = z.infer<typeof templateContentBlockSchema>;

export const serializeTemplateContentBlocks = (
  blocks: TemplateContentBlock[],
): { body: string; buttons: TemplateActionButton[] } => ({
  body: blocks
    .flatMap((block) => {
      if (block.type === "heading" || block.type === "paragraph") {
        return [block.text.trim()];
      }
      if (block.type === "input") {
        return [`${block.label.trim()}: {{${block.variable.trim()}}}`];
      }
      return [];
    })
    .filter(Boolean)
    .join("\n\n"),
  buttons: blocks.flatMap((block) =>
    block.type === "button" ? [block.button] : [],
  ),
});

export const legacyTemplateToContentBlocks = (template: {
  body?: string;
  subject?: string;
  header?: string;
  footer?: string;
  buttons?: TemplateActionButton[];
}): TemplateContentBlock[] => {
  const blocks: TemplateContentBlock[] = [];
  const heading = template.subject || template.header || "";
  if (heading.trim()) {
    blocks.push({
      id: "legacy-heading",
      type: "heading",
      text: heading,
    });
  }
  if (template.body?.trim()) {
    blocks.push({
      id: "legacy-body",
      type: "paragraph",
      text: template.body,
    });
  }
  if (template.footer?.trim()) {
    blocks.push({
      id: "legacy-footer",
      type: "paragraph",
      text: template.footer,
    });
  }
  for (const [index, button] of (template.buttons || []).entries()) {
    blocks.push({
      id: `legacy-button-${index}`,
      type: "button",
      button,
    });
  }
  return blocks;
};
