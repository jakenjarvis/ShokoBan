## 変更概要
- 対応する設計書 / IF定義書 / チェックリスト項目:

## 遵守確認（AGENTS.md）
- [ ] `docs/norms/ENGINEERING_PRINCIPLES.md` および該当する個別 IF 定義書（`docs/interfaces/`）を参照済み
- [ ] 3 抽象層依存（`survival-arbiter` → `orchestrator` → `pure-logic-boundary`）および純粋性境界を遵守
- [ ] 禁止ブラウザ API（`window.alert` / `window.confirm` / `window.open` / `dangerouslySetInnerHTML`）未使用
- [ ] 機密情報（API キー・平文個人情報・復号鍵）をコード・ログ・テストフィクスチャへ混入させていない
- [ ] 弁護士法 72 条免責および立場ニュートラル設計を維持

## 検証結果
- [ ] `npm run format:check`
- [ ] `npm run lint`
- [ ] `npm run test`
- [ ] `npm run build`
