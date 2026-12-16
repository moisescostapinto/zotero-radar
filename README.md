# Zotero Radar (extensão para Firefox)

Extensão que monitora a OpenAlex em busca de **novos artigos acadêmicos
semelhantes aos da sua biblioteca do Zotero**, usando os vínculos de
trabalhos relacionados (`related_works`) da OpenAlex como motor de
recomendação.

## Como funciona

1. A extensão lê os itens da sua biblioteca Zotero **via API Web** (somente leitura),
   usando a chave de API que você informar.
2. Cada artigo da biblioteca é mapeado para um registro da OpenAlex
   (pelo DOI; sem DOI, pelo título).
3. Até 30 artigos da biblioteca (configurável) são usados como "seeds":
   a extensão coleta os `related_works` de cada um.
4. Candidatos com mais vínculos com seus seeds são detalhados, filtrados
   (data de publicação, já presentes na biblioteca, já vistos antes) e
   **pontuados** por: nº de vínculos, recência, citações, acesso aberto e
   termos do vocabulário da sua biblioteca.
5. Artigos acima da pontuação mínima aparecem no popup e no painel completo.
   A verificação roda automaticamente 1× ao dia e pode ser disparada
   manualmente a qualquer momento.

Nada é enviado para serviços além das APIs públicas do Zotero e da OpenAlex
(que rodam no seu navegador). O e-mail opcional nas configurações serve
apenas para o "polite pool" da OpenAlex.

## Instalação (temporária, para testar)

1. Abra o Firefox e vá em `about:debugging#/runtime/this-firefox`.
2. Clique em **"Carregar extensão temporária…"**.
3. Selecione o arquivo `manifest.json` desta pasta.
4. A extensão abre as configurações automaticamente no primeiro uso.

> Extensões temporárias são removidas ao reiniciar o Firefox. Para uso
> permanente, é preciso assinar o pacote no [addons.mozilla.org](https://addons.mozilla.org/developers/)
> (empacote os arquivos em um `.zip` e envie para autoassinatura).

## Configuração

1. Crie uma chave de API em <https://www.zotero.org/settings/keys/new>
   com **"Allow library access: Read only"**.
2. Copie também o **userID** mostrado na mesma página
   ("Your userID for use in API calls is XXXXXX").
3. Nas configurações da extensão (⚙ no popup ou `about:addons` → Zotero Radar),
   informe userID e chave. Opcionalmente, informe um **ID de coleção** para
   acompanhar apenas uma coleção.
4. Clique em **"Testar conexão"** e depois em **"Verificar agora"**.

## Estrutura do código

```
manifest.json          # Manifest V2, permissões mínimas (storage, alarms, APIs)
icons/radar.svg
src/lib/compat.js      # browser/chrome shim
src/lib/store.js       # persistência (settings, recomendações, estado)
src/lib/zotero.js      # cliente da API Web do Zotero (v3)
src/lib/openalex.js    # cliente da OpenAlex (DOI, related_works, lotes)
src/lib/scoring.js     # pontuação de similaridade
src/background.js      # agendamento diário + orquestração da verificação
src/options/           # página de configurações
src/popup/             # popup de resumo com os 5 melhores artigos novos
src/panel/             # painel completo: filtros, busca, lidos, histórico
```

## Limitações conhecidas

- Itens do Zotero sem DOI são resolvidos por título (limite de 15 por
  verificação) — títulos muito genéricos podem mapear para o artigo errado.
- A OpenAlex cobre bem periódicos e congressos indexados; livros e capítulos
  podem não aparecer como recomendações.
- A pontuação é heurística (não é aprendizado de máquina): ajuste a
  **pontuação mínima** nas configurações se houver muito ruído.
