"""Refinamento de fala com o Whisper residente do plugin.

O Nemotron em streaming reconhece bem frases, mas devolve vazio para palavras
curtas isoladas ("sim", "não") em boa parte das vezes e, com idioma fixo em
português, traduz ou deturpa falas em inglês. Este módulo mantém a escolha de
idioma e a confiança, mas delega a inferência ao servidor Whisper residente do
backend através de /conversation/stt, sem iniciar outro processo.
"""
import base64
import io
import json
import os
import urllib.parse
import urllib.request
import wave

# Abaixo disso a transcrição é considerada duvidosa. As palavras curtas reais
# do usuário ficaram entre -0,08 e -0,57; tentativas durante interrupção podem
# chegar perto de -0,9.
MIN_AVG_LOGPROB = -0.95
# Detecção automática de idioma só é usada em falas com duração suficiente.
# A transcrição no idioma detectado já vale para a fala atual; o idioma ativo
# da conversa só muda depois de duas falas seguidas no mesmo idioma novo. Isso
# evita que uma frase curta ambígua (sotaque forte) troque a conversa inteira.
LANG_DETECT_MIN_SPEECH_S = 0.7
LANG_DETECT_MIN_PROB = 0.6
# Abaixo disso a detecção automática é fraca demais para contrariar o idioma
# ativo (uma fala em inglês com sotaque chega a ser rotulada como português
# com probabilidade perto de 0,66).
LANG_SWITCH_MIN_PROB = 0.80
LANG_SWITCH_CONFIRMATIONS = 2
# O resultado no outro idioma precisa ser melhor que o idioma ativo por esta
# margem para ser preferido na fala atual.
LANG_SWITCH_MARGIN = 0.04
SUPPORTED_LANGS = ("pt", "en")
NAME_TO_CODE = {
    "portuguese": "pt",
    "english": "en",
    "spanish": "es",
    "french": "fr",
    "german": "de",
    "italian": "it",
    "russian": "ru",
    "japanese": "ja",
    "chinese": "zh",
    "korean": "ko",
}


class WhisperFallback:
    def __init__(self, lang="pt", base_url=None, token=None):
        code = (lang or "pt").strip().lower().split("-")[0]
        # O idioma ativo começa pelo idioma pedido na linha de comando; em
        # "auto" assume português, que é o padrão da conversa.
        self.start_lang = code if code in SUPPORTED_LANGS else "pt"
        self.active_lang = self.start_lang
        self.last_lang = self.active_lang
        self._pending_lang = None
        self._pending_count = 0
        self.lang = code if code and code != "auto" else "auto"
        self.base_url = (base_url or os.environ.get("VOICE_STT_URL") or "").rstrip("/")
        self.token = token or os.environ.get("VOICE_CONVERSATION_TOKEN") or ""
        self._failed = False

    @property
    def available(self):
        return bool(self.base_url and self.token) and not self._failed

    def start(self):
        """Não sobe processo algum: o Whisper residente já pertence ao plugin."""
        if not self.available:
            self._failed = True
            return False
        return True

    @staticmethod
    def _wav_bytes(pcm, rate):
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(rate)
            wav.writeframes(pcm)
        return buf.getvalue()

    def _infer(self, pcm, rate, lang, timeout=12.0):
        """Devolve (texto, avg_logprob, idioma_detectado, prob_do_idioma)."""
        if not self.available:
            return "", -99.0, "", 0.0
        wav = self._wav_bytes(pcm, rate)
        payload = json.dumps({
            "audioBase64": base64.b64encode(wav).decode("ascii"),
            "language": lang,
        }).encode("utf-8")
        url = f"{self.base_url}/conversation/stt?token={urllib.parse.quote(self.token)}"
        request = urllib.request.Request(
            url, data=payload, headers={"Content-Type": "application/json"}, method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                data = json.loads(response.read().decode("utf-8", "replace"))
        except Exception:
            return "", -99.0, "", 0.0
        text = " ".join(str(data.get("text", "")).split()).strip()
        avg = float(data.get("avgLogprob", -99.0) if data.get("avgLogprob") is not None else -99.0)
        raw_lang = str(data.get("detectedLanguage", "")).lower()
        detected = NAME_TO_CODE.get(raw_lang, raw_lang if raw_lang in SUPPORTED_LANGS else "")
        prob = float(data.get("detectedProbability", 0.0) or 0.0)
        return text, avg, detected, prob

    @staticmethod
    def _good(text, avg):
        return bool(text) and avg >= MIN_AVG_LOGPROB

    def transcribe(self, pcm, rate, speech_s=1.0, timeout=8.0):
        """Devolve o texto reconhecido ou None se indisponível/duvidoso.

        `speech_s` é a duração estimada da fala acima do limiar; trechos muito
        curtos (ruídos) não vão para o Whisper, que alucina palavras neles.
        O idioma escolhido fica em `last_lang`; o idioma ativo da conversa fica
        em `active_lang` e só muda com evidência forte.
        """
        self.last_lang = self.active_lang
        if not pcm or not self.available or self._failed:
            return None
        if speech_s is not None and speech_s < 0.24:
            return None
        if not self.start():
            return None

        active = self.active_lang
        auto_text = None
        auto_avg = None
        auto_lang = ""
        auto_prob = 0.0

        def clear_pending():
            self._pending_lang = None
            self._pending_count = 0

        def confirm_lang(lang):
            if lang == self._pending_lang:
                self._pending_count += 1
            else:
                self._pending_lang = lang
                self._pending_count = 1
            if self._pending_count >= LANG_SWITCH_CONFIRMATIONS:
                self.active_lang = lang
                clear_pending()

        # Em falas longas, a detecção automática identifica o idioma falado.
        # Ela decide a transcrição desta fala quando é claramente melhor que o
        # idioma ativo, mas o idioma ativo só é trocado de forma persistente
        # depois de duas falas seguidas no novo idioma.
        if speech_s is not None and speech_s >= LANG_DETECT_MIN_SPEECH_S:
            auto_text, auto_avg, auto_lang, auto_prob = self._infer(
                pcm, rate, "auto", timeout=timeout)
            if auto_lang == active and self._good(auto_text, auto_avg):
                clear_pending()
                self.last_lang = active
                return auto_text
            if (auto_lang in SUPPORTED_LANGS
                    and auto_prob >= LANG_SWITCH_MIN_PROB
                    and self._good(auto_text, auto_avg)):
                active_text, active_avg, _, _ = self._infer(
                    pcm, rate, active, timeout=timeout)
                if self._good(active_text, active_avg) \
                        and auto_avg <= active_avg + LANG_SWITCH_MARGIN:
                    clear_pending()
                    self.last_lang = active
                    return active_text
                confirm_lang(auto_lang)
                self.last_lang = auto_lang
                return auto_text

        # Em falas curtas o mesmo som pode ser confundido com outro idioma
        # ("sim" vira "see"), então vale o idioma ativo da conversa.
        active_text, active_avg, _, _ = self._infer(pcm, rate, active, timeout=timeout)
        if self._good(active_text, active_avg):
            clear_pending()
            self.last_lang = active
            return active_text

        # Se o idioma ativo falhou, tenta o outro idioma suportado.
        other = "en" if active == "pt" else "pt"
        other_text, other_avg, _, _ = self._infer(pcm, rate, other, timeout=timeout)
        if self._good(other_text, other_avg):
            if other_avg > active_avg + 0.25:
                self.active_lang = other
                clear_pending()
            self.last_lang = other
            return other_text
        if auto_lang in SUPPORTED_LANGS and self._good(auto_text, auto_avg):
            confirm_lang(auto_lang)
            self.last_lang = auto_lang
            return auto_text
        return None

    def close(self):
        pass
