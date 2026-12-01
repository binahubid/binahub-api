export const broadcastEmailSender = "Bilal Dwi Nugraha <connects@binahub.id>";
export const diagnosisEmailSender = "BinaHub Insights <insights@binahub.id>";

export function proposalEmailSender(name = "BinaHub Solutions") {
  const displayName = name.replace(/[\r\n<>"\\,]/g, "").trim() || "BinaHub Solutions";
  return `${displayName} <solutions@binahub.id>`;
}
