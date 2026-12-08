"use client";

import { useState } from "react";
import { api, errorMessage } from "../lib/product-client";

export function DeleteMissionAction({
  missionId,
  missionTitle,
  classroomName,
  onDeleted,
}: {
  missionId: string;
  missionTitle: string;
  classroomName: string;
  onDeleted: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  async function remove() {
    if (pending) return;

    setPending(true);
    setError("");
    try {
      await api("deleteMission", { params: { id: missionId } });
      onDeleted();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mission-delete-action-item">
      {/* O aviso explica o impacto antes da confirmação. A autorização real é
          feita novamente pela API e não depende deste controle visual. */}
      <button type="button" className="button button-outline" disabled={pending} aria-expanded={confirming} aria-controls={`delete-warning-${missionId}`} onClick={() => { setError(""); setConfirming(value => !value); }}>
        Excluir atividade
      </button>
      {confirming && <section className="mission-delete-warning" id={`delete-warning-${missionId}`} aria-labelledby={`delete-warning-title-${missionId}`}>
        <h3 id={`delete-warning-title-${missionId}`}>Exclusão permanente</h3>
        <p>A atividade <strong>“{missionTitle}”</strong> da turma <strong>“{classroomName}”</strong> e todo o histórico vinculado serão apagados. Essa ação não pode ser desfeita.</p>
        <ul>
          <li>respostas, rascunhos e arquivos enviados pelos alunos;</li>
          <li>feedback, notas, validações e relatos de barreiras;</li>
          <li>equipes, participações e configurações dessa atividade;</li>
          <li>materiais e arquivos de apoio vinculados.</li>
        </ul>
        <p>Esses dados deixarão de estar disponíveis para você e para os alunos. Se precisar consultar o histórico depois, cancele e arquive a atividade.</p>
        {error && <p role="alert">{error}</p>}
        <div className="mission-delete-warning-actions">
          <button type="button" className="button button-outline" disabled={pending} onClick={() => setConfirming(false)}>Cancelar</button>
          <button type="button" className="button button-danger" disabled={pending} onClick={() => void remove()}>{pending ? "Excluindo atividade e histórico…" : "Excluir atividade e histórico"}</button>
        </div>
      </section>}
      {error && !confirming && <p role="alert">{error}</p>}
    </div>
  );
}
