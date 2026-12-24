# Git

- Quando o usuário pedir commit ou push, faça direto na `main`. Não crie branch nem PR, a menos que ele peça.
- Isso não autoriza commits por conta própria: só faça commit ou push quando o usuário pedir.
- Depois de um merge concluído com sucesso, apague a branch de origem, local e no GitHub, sem perguntar. Antes, confirme que o destino já foi enviado ao GitHub e contém todos os commits dela. Use `git branch -d`, nunca `-D`, e nunca apague a `main`.
