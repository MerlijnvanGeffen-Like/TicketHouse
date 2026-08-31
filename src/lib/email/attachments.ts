/** Resend expects base64 strings when sending attachment bytes via JSON. */
export type InlineImageAttachment = {
  filename: string;
  content: string;
  contentType: string;
  contentId: string;
};

export function inlineImageAttachment(input: {
  filename: string;
  content: Buffer;
  contentType: string;
  contentId: string;
}): InlineImageAttachment {
  return {
    filename: input.filename,
    content: input.content.toString("base64"),
    contentType: input.contentType,
    contentId: input.contentId,
  };
}
