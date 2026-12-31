Entendi, desculpa — vou só listar os comandos, sem olhar esta máquina.

Para ver a velocidade do link, que é o que foi negociado com o cabo ou switch: `ethtool <interface> | grep Speed`, trocando `<interface>` pelo nome da placa de rede, como `eth0` ou `enp3s0`. Para descobrir o nome, use `ip -br addr`.

Para ver o tráfego em tempo real, em megabits por segundo: instale com `sudo apt install nload` e rode `nload`. A tecla de seta troca de interface. Alternativas são `bmon` e `ifstat`, também disponíveis no apt.

Para ver qual processo está usando a banda: `sudo apt install nethogs` e depois `sudo nethogs`.

Para medir a velocidade da internet: `sudo apt install speedtest-cli` e rode `speedtest-cli`.

Sem instalar nada, dá para ver os totais acumulados com `ip -s link show <interface>`, mas é um total desde o boot, não a taxa do momento.
