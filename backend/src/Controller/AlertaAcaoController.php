<?php

declare(strict_types=1);

namespace EcoMining\Controller;

use DateTimeImmutable;
use EcoMining\Config\HttpResponse;
use EcoMining\Domain\AcaoCorretiva;
use EcoMining\Domain\Usuario;
use EcoMining\Repository\AcaoCorretivaRepository;
use EcoMining\Repository\AlertaRepository;
use EcoMining\Repository\AuditoriaRepository;
use EcoMining\Repository\NotificacaoRepository;
use EcoMining\Repository\UsuarioRepository;
use EcoMining\Service\AuthService;
use EcoMining\Service\NotificacaoService;
use InvalidArgumentException;
use PDO;
use RuntimeException;

final class AlertaAcaoController
{
    public function __construct(
        private PDO $pdo,
        private AuthService $authService,
        private AlertaRepository $alertaRepo,
        private AcaoCorretivaRepository $acaoRepo,
        private UsuarioRepository $usuarioRepo,
        private AuditoriaRepository $auditoriaRepo,
        private ?NotificacaoRepository $notificacaoRepo = null,
        private ?NotificacaoService $notificacaoService = null
    ) {
    }

    public function listarAlertas(): never
    {
        $this->authService->exigirAutenticacao();
        $status = !empty($_GET['status']) ? (string) $_GET['status'] : null;
        $nivel = !empty($_GET['nivel']) ? (string) $_GET['nivel'] : null;

        HttpResponse::json([
            'alertas' => $this->alertaRepo->listar($status, $nivel, 120),
        ]);
    }

    public function listarAcoes(): never
    {
        $this->authService->exigirAutenticacao();
        $status = !empty($_GET['status']) ? (string) $_GET['status'] : null;
        $areaId = !empty($_GET['area_id']) ? (int) $_GET['area_id'] : null;

        $responsaveis = array_values(array_filter(
            $this->usuarioRepo->listarTodos(true),
            static fn (array $u): bool => in_array($u['perfil'], ['tecnico', 'gestor'], true)
        ));

        HttpResponse::json([
            'acoes' => $this->acaoRepo->listar($status, $areaId),
            'alertas_ativos' => $this->alertaRepo->listar('Ativo', null, 50),
            'responsaveis' => $responsaveis,
        ]);
    }

    public function timeline(int $acaoId): never
    {
        $this->authService->exigirAutenticacao();
        $acao = $this->acaoRepo->buscarPorId($acaoId);
        if ($acao === null) {
            HttpResponse::error('Ação corretiva não encontrada.', 404);
        }

        $tipoFallback = (string) ($acao['tipo_sensor'] ?? 'turbidez');

        HttpResponse::json([
            'acao' => $acao,
            'timeline' => $this->acaoRepo->listarTimeline($acaoId),
            'checklist' => $this->acaoRepo->listarChecklist($acaoId, $tipoFallback),
            'evidencias' => $this->acaoRepo->listarEvidencias($acaoId),
            'requisitos_conclusao' => $this->acaoRepo->resumoRequisitosConclusao($acaoId, $tipoFallback),
            'disparos_externos' => $this->notificacaoRepo
                ? $this->notificacaoRepo->listarDisparosExternos((int) $acao['alerta_id'], 30)
                : [],
        ]);
    }

    /**
     * POST /api/acoes/{id}/status — Tecnico, Gestor ou Admin avanca o status com registro no diario de bordo.
     */
    public function atualizarStatus(int $acaoId): never
    {
        $user = $this->authService->exigirAutenticacao();
        $body = HttpResponse::readJsonBody();

        $acao = $this->acaoRepo->buscarPorId($acaoId);
        if ($acao === null) {
            HttpResponse::error('Ação corretiva não encontrada.', 404);
        }

        $novoStatus = trim((string) ($body['status'] ?? ''));
        $comentario = trim((string) ($body['comentario'] ?? ''));

        if (!in_array($novoStatus, AcaoCorretiva::STATUS_VALIDOS, true)) {
            throw new InvalidArgumentException('Status inválido. Use Pendente, Em curso ou Concluida.');
        }
        if ($comentario === '') {
            throw new InvalidArgumentException('Informe uma anotação técnica no diário de bordo para registrar a mudança de status.');
        }

        // Regra de Negocio: Bloqueia transicao para Concluida sem 100% do checklist + ao menos 1 evidencia fotografica
        if ($novoStatus === 'Concluida') {
            $tipoFallback = (string) ($acao['tipo_sensor'] ?? 'turbidez');
            $req = $this->acaoRepo->resumoRequisitosConclusao($acaoId, $tipoFallback);
            if (!$req['checklist_completo'] || $req['total_evidencias'] < 1) {
                throw new InvalidArgumentException(sprintf(
                    'Conclusão bloqueada: é obrigatório concluir todos os itens do checklist (%d/%d concluídos) e anexar ao menos 1 evidência fotográfica (%d anexada).',
                    $req['concluidos_obrigatorios'],
                    $req['total_obrigatorios'],
                    $req['total_evidencias']
                ));
            }

            $itensOk = array_map(
                static fn (array $i): string => '✓ ' . $i['descricao'],
                $this->acaoRepo->listarChecklist($acaoId, $tipoFallback)
            );
            $comentario .= "\n[Checklist Validado: " . implode(' | ', $itensOk) . sprintf(' • %d foto(s) anexada(s)]', $req['total_evidencias']);
        }

        $statusAnterior = (string) $acao['status'];
        $tipoEvento = match ($novoStatus) {
            'Em curso' => 'ACEITE_TECNICO',
            'Concluida' => 'CONCLUSAO',
            default => 'ATUALIZACAO_STATUS',
        };

        $this->pdo->beginTransaction();
        try {
            // Se um tecnico aceita uma tarefa pendente, assume a responsabilidade operacional caso deseje
            $assumirResp = ($novoStatus === 'Em curso' && $user['perfil'] === Usuario::PERFIL_TECNICO);
            $this->acaoRepo->atualizarStatus(
                $acaoId,
                $novoStatus,
                $assumirResp ? (int) $user['id'] : null,
                $assumirResp ? (string) $user['nome'] : null
            );

            if ($novoStatus === 'Em curso') {
                $this->alertaRepo->atualizarStatus((int) $acao['alerta_id'], 'Em tratativa');
            } elseif ($novoStatus === 'Concluida') {
                $this->alertaRepo->atualizarStatus((int) $acao['alerta_id'], 'Resolvido');
            }

            $this->acaoRepo->registrarEventoTimeline(
                $acaoId,
                (int) $user['id'],
                (string) $user['nome'],
                (string) $user['perfil'],
                $tipoEvento,
                $statusAnterior,
                $novoStatus,
                $comentario
            );

            $this->auditoriaRepo->registrar(
                (int) $user['id'],
                (string) $user['nome'],
                (string) $user['perfil'],
                'ACOES_CORRETIVAS',
                $tipoEvento,
                ['acao_id' => $acaoId, 'de' => $statusAnterior, 'para' => $novoStatus],
                HttpResponse::clientIp()
            );

            $this->pdo->commit();
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }

        HttpResponse::json([
            'mensagem' => sprintf('Status da ação #%d atualizado para "%s".', $acaoId, $novoStatus),
            'acao' => $this->acaoRepo->buscarPorId($acaoId),
        ]);
    }

    /**
     * POST /api/acoes/{id}/diario — Adiciona entrada imutavel no diario de bordo sem mudar o status.
     */
    public function adicionarDiario(int $acaoId): never
    {
        $user = $this->authService->exigirAutenticacao();
        $body = HttpResponse::readJsonBody();

        $acao = $this->acaoRepo->buscarPorId($acaoId);
        if ($acao === null) {
            HttpResponse::error('Ação corretiva não encontrada.', 404);
        }

        $comentario = trim((string) ($body['comentario'] ?? ''));
        if ($comentario === '') {
            throw new InvalidArgumentException('O texto do diário de bordo não pode estar vazio.');
        }

        $this->acaoRepo->registrarEventoTimeline(
            $acaoId,
            (int) $user['id'],
            (string) $user['nome'],
            (string) $user['perfil'],
            'DIARIO_BORDO',
            (string) $acao['status'],
            (string) $acao['status'],
            $comentario
        );

        HttpResponse::json([
            'mensagem' => 'Apontamento registrado na timeline imutável do incidente.',
            'timeline' => $this->acaoRepo->listarTimeline($acaoId),
        ], 201);
    }

    /**
     * POST /api/acoes/{id}/delegar — Gestor/Admin delega responsavel, prioridade e prazo SLA.
     */
    public function delegar(int $acaoId): never
    {
        $gestor = $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);
        $body = HttpResponse::readJsonBody();

        $acao = $this->acaoRepo->buscarPorId($acaoId);
        if ($acao === null) {
            HttpResponse::error('Ação corretiva não encontrada.', 404);
        }

        $responsavelId = !empty($body['responsavel_id']) ? (int) $body['responsavel_id'] : null;
        $prioridade = trim((string) ($body['prioridade'] ?? $acao['prioridade']));
        $prazoInput = trim((string) ($body['prazo_sla'] ?? ''));
        $comentario = trim((string) ($body['comentario'] ?? 'Delegação atualizada pela gestão ambiental.'));

        if (!in_array($prioridade, AcaoCorretiva::PRIORIDADES_VALIDAS, true)) {
            throw new InvalidArgumentException('Prioridade inválida.');
        }

        $respNome = trim((string) ($body['responsavel_nome'] ?? ''));
        if ($responsavelId !== null) {
            $u = $this->usuarioRepo->buscarPorId($responsavelId);
            if ($u === null) {
                throw new InvalidArgumentException('Usuário responsável selecionado não existe.');
            }
            $respNome = $u->getNome();
        }
        if ($respNome === '') {
            throw new InvalidArgumentException('Informe o responsável pela ação corretiva.');
        }

        $prazoSla = $acao['prazo_sla'];
        if ($prazoInput !== '') {
            try {
                $prazoSla = (new DateTimeImmutable($prazoInput))->format('Y-m-d H:i:sP');
            } catch (\Throwable) {
                throw new InvalidArgumentException('Formato de prazo SLA inválido.');
            }
        }

        $this->acaoRepo->delegar($acaoId, $responsavelId, $respNome, $prioridade, (string) $prazoSla);
        $this->acaoRepo->registrarEventoTimeline(
            $acaoId,
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'DELEGACAO_GESTOR',
            (string) $acao['status'],
            (string) $acao['status'],
            sprintf('Delegado para %s (Prioridade: %s). %s', $respNome, $prioridade, $comentario)
        );

        $this->notificacaoService?->notificarDelegacaoAcao(
            (int) $acao['alerta_id'],
            $acaoId,
            $responsavelId,
            $respNome,
            $prioridade,
            (string) $gestor['nome']
        );

        $this->auditoriaRepo->registrar(
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'ACOES_CORRETIVAS',
            'DELEGAR_ACAO',
            ['acao_id' => $acaoId, 'responsavel' => $respNome, 'prioridade' => $prioridade],
            HttpResponse::clientIp()
        );

        HttpResponse::json([
            'mensagem' => 'Ação corretiva delegada com sucesso.',
            'acao' => $this->acaoRepo->buscarPorId($acaoId),
        ]);
    }

    /**
     * POST /api/acoes/{id}/validar — Gestor/Admin homologa a eficacia de uma acao concluida.
     */
    public function validar(int $acaoId): never
    {
        $gestor = $this->authService->exigirPerfis([Usuario::PERFIL_GESTOR, Usuario::PERFIL_ADMIN]);
        $body = HttpResponse::readJsonBody(true);

        $acao = $this->acaoRepo->buscarPorId($acaoId);
        if ($acao === null) {
            HttpResponse::error('Ação corretiva não encontrada.', 404);
        }
        if ($acao['status'] !== 'Concluida') {
            throw new InvalidArgumentException('Apenas ações corretivas com status "Concluída" podem ser homologadas.');
        }

        $parecer = trim((string) ($body['comentario'] ?? 'Eficácia da tratativa validada pela gestão ambiental.'));

        $this->acaoRepo->validarGestor($acaoId, (string) $gestor['nome']);
        $this->acaoRepo->registrarEventoTimeline(
            $acaoId,
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'VALIDACAO_GESTOR',
            'Concluida',
            'Concluida',
            $parecer
        );

        $this->auditoriaRepo->registrar(
            (int) $gestor['id'],
            (string) $gestor['nome'],
            (string) $gestor['perfil'],
            'ACOES_CORRETIVAS',
            'VALIDAR_CONCLUSAO',
            ['acao_id' => $acaoId],
            HttpResponse::clientIp()
        );

        HttpResponse::json([
            'mensagem' => 'Ação corretiva validada e homologada pela gestão.',
            'acao' => $this->acaoRepo->buscarPorId($acaoId),
        ]);
    }

    /**
     * POST /api/acoes/{id}/checklist — Marca ou desmarca item do checklist dinamico.
     */
    public function atualizarChecklist(int $acaoId): never
    {
        $user = $this->authService->exigirAutenticacao();
        $acao = $this->acaoRepo->buscarPorId($acaoId);
        if ($acao === null) {
            HttpResponse::error('Ação corretiva não encontrada.', 404);
        }

        $body = HttpResponse::readJsonBody();
        $itemId = (int) ($body['item_id'] ?? 0);
        $concluido = (bool) ($body['concluido'] ?? false);

        if ($itemId <= 0) {
            throw new InvalidArgumentException('Informe o item_id válido do checklist.');
        }

        if (!$this->acaoRepo->atualizarItemChecklist($acaoId, $itemId, $concluido, (string) $user['nome'])) {
            HttpResponse::error('Item do checklist não encontrado para esta ação.', 404);
        }

        $tipoFallback = (string) ($acao['tipo_sensor'] ?? 'turbidez');
        $checklist = $this->acaoRepo->listarChecklist($acaoId, $tipoFallback);
        $req = $this->acaoRepo->resumoRequisitosConclusao($acaoId, $tipoFallback);

        HttpResponse::json([
            'mensagem' => 'Checklist atualizado com sucesso.',
            'checklist' => $checklist,
            'requisitos_conclusao' => $req,
        ]);
    }

    /**
     * POST /api/acoes/{id}/evidencias — Upload seguro de evidencia fotografica (jpg/png/webp, max 5MB).
     */
    public function uploadEvidencia(int $acaoId): never
    {
        $user = $this->authService->exigirAutenticacao();
        $acao = $this->acaoRepo->buscarPorId($acaoId);
        if ($acao === null) {
            HttpResponse::error('Ação corretiva não encontrada.', 404);
        }

        if (!isset($_FILES['foto']) || !is_array($_FILES['foto'])) {
            throw new InvalidArgumentException('Selecione uma imagem de evidência no campo "foto".');
        }

        $file = $_FILES['foto'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            throw new InvalidArgumentException('Falha na transmissão do arquivo de imagem (código ' . (int) ($file['error'] ?? -1) . ').');
        }

        $maxBytes = 5 * 1024 * 1024; // 5 MB
        $tamanho = (int) ($file['size'] ?? 0);
        if ($tamanho <= 0 || $tamanho > $maxBytes) {
            throw new InvalidArgumentException('A evidência fotográfica deve ter tamanho entre 1 KB e 5 MB.');
        }

        $tmpPath = (string) $file['tmp_name'];
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime = $finfo ? (string) finfo_file($finfo, $tmpPath) : '';
        if ($finfo) {
            finfo_close($finfo);
        }

        $mimesPermitidos = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
        ];

        if (!isset($mimesPermitidos[$mime])) {
            throw new InvalidArgumentException('Formato inválido. Envie apenas fotos JPG, PNG ou WEBP.');
        }

        $extReal = $mimesPermitidos[$mime];
        $nomeOriginal = mb_substr(basename((string) ($file['name'] ?? 'evidencia.' . $extReal)), 0, 180);
        $observacao = mb_substr(trim((string) ($_POST['observacao'] ?? '')), 0, 240);

        $sha = substr((string) hash_file('sha256', $tmpPath), 0, 16);
        $arquivoHash = sprintf('ev_%d_%s_%s.%s', $acaoId, bin2hex(random_bytes(6)), $sha, $extReal);

        $uploadDir = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'evidencias';
        if (!is_dir($uploadDir) && !mkdir($uploadDir, 0775, true) && !is_dir($uploadDir)) {
            throw new RuntimeException('Não foi possível inicializar o diretório persistente de evidências.');
        }

        $destinoFisico = $uploadDir . DIRECTORY_SEPARATOR . $arquivoHash;
        if (!move_uploaded_file($tmpPath, $destinoFisico)) {
            throw new RuntimeException('Não foi possível gravar a imagem no volume de evidências.');
        }

        $caminhoUrl = '/uploads/evidencias/' . $arquivoHash;

        $this->pdo->beginTransaction();
        try {
            $evidenciaId = $this->acaoRepo->registrarEvidencia([
                'acao_id' => $acaoId,
                'usuario_id' => (int) $user['id'],
                'enviado_por' => (string) $user['nome'],
                'nome_original' => $nomeOriginal,
                'arquivo_hash' => $arquivoHash,
                'mime_type' => $mime,
                'tamanho_bytes' => $tamanho,
                'caminho_url' => $caminhoUrl,
                'observacao' => $observacao !== '' ? $observacao : null,
            ]);

            $textoTimeline = sprintf(
                'Evidência fotográfica anexada (%s)%s. [FOTO:%s]',
                $nomeOriginal,
                $observacao !== '' ? ' — ' . $observacao : '',
                $caminhoUrl
            );

            $this->acaoRepo->registrarEventoTimeline(
                $acaoId,
                (int) $user['id'],
                (string) $user['nome'],
                (string) $user['perfil'],
                'EVIDENCIA_FOTOGRAFICA',
                (string) $acao['status'],
                (string) $acao['status'],
                $textoTimeline
            );

            $this->auditoriaRepo->registrar(
                (int) $user['id'],
                (string) $user['nome'],
                (string) $user['perfil'],
                'ACOES_CORRETIVAS',
                'UPLOAD_EVIDENCIA',
                ['acao_id' => $acaoId, 'evidencia_id' => $evidenciaId, 'arquivo' => $arquivoHash],
                HttpResponse::clientIp()
            );

            $this->pdo->commit();
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            @unlink($destinoFisico);
            throw $e;
        }

        $tipoFallback = (string) ($acao['tipo_sensor'] ?? 'turbidez');
        HttpResponse::json([
            'mensagem' => 'Evidência fotográfica registrada na timeline imutável.',
            'evidencias' => $this->acaoRepo->listarEvidencias($acaoId),
            'requisitos_conclusao' => $this->acaoRepo->resumoRequisitosConclusao($acaoId, $tipoFallback),
            'timeline' => $this->acaoRepo->listarTimeline($acaoId),
        ], 201);
    }

    /**
     * GET /api/notificacoes — Lista notificacoes internas do sino para o usuario autenticado.
     */
    public function listarNotificacoes(): never
    {
        $user = $this->authService->exigirAutenticacao();
        if ($this->notificacaoRepo === null) {
            HttpResponse::json(['nao_lidas' => 0, 'itens' => []]);
        }

        $dados = $this->notificacaoRepo->listarInternasParaUsuario(
            (int) $user['id'],
            (string) $user['perfil'],
            25
        );

        HttpResponse::json($dados);
    }

    /**
     * POST /api/notificacoes/ler — Marca uma ou todas as notificacoes do sino como lidas.
     */
    public function marcarNotificacoesLidas(): never
    {
        $user = $this->authService->exigirAutenticacao();
        $body = HttpResponse::readJsonBody(true);
        $notifId = !empty($body['id']) ? (int) $body['id'] : null;

        $atualizadas = $this->notificacaoRepo
            ? $this->notificacaoRepo->marcarComoLidas((int) $user['id'], (string) $user['perfil'], $notifId)
            : 0;

        HttpResponse::json([
            'mensagem' => 'Notificações marcadas como lidas.',
            'atualizadas' => $atualizadas,
        ]);
    }
}
