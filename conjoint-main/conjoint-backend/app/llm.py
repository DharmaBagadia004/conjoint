"""Server-configured LLM adapters. Credentials and endpoint URLs never come from clients."""
import json
import os
import re
from urllib import error, request


PROVIDERS = {
    "openai": ("OpenAI", "https://api.openai.com/v1", "OPENAI_API_KEY"),
    "anthropic": ("Anthropic", "https://api.anthropic.com/v1", "ANTHROPIC_API_KEY"),
    "gemini": ("Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY"),
    "ollama": ("Ollama", "http://localhost:11434/v1", "OLLAMA_API_KEY"),
}


def available_models():
    models = []
    for provider, (label, _, key_env) in PROVIDERS.items():
        prefix = provider.upper()
        default = os.getenv(f"{prefix}_MODEL", "gpt-6-luna" if provider == "openai" else "")
        names = os.getenv(f"{prefix}_MODELS", default).split(",")
        for name in dict.fromkeys(name.strip() for name in names if name.strip()):
            if len(name) > 255:
                continue
            configured = provider == "ollama" or bool(os.getenv(key_env, "").strip())
            models.append({
                "id": f"{provider}:{name}", "provider": provider, "model": name,
                "label": f"{label} / {name}", "configured": configured,
                "unavailable_reason": "" if configured else f"Set {key_env} on the backend.",
            })
    return models


def select_model(model_id=None):
    models = available_models()
    if model_id is None:
        model = next((item for item in models if item["configured"]), None)
    else:
        model = next((item for item in models if item["id"] == model_id), None)
    if model is None:
        raise ValueError("Select a model configured in the backend's *_MODELS environment variables.")
    if not model["configured"]:
        raise ValueError(model["unavailable_reason"])
    return model


def parse_choice(content):
    if not isinstance(content, str):
        raise RuntimeError("The model returned no textual choice.")
    content = content.strip()
    if content.startswith("```"):
        content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.IGNORECASE).strip()
    try:
        result = json.loads(content)
    except (json.JSONDecodeError, TypeError):
        result = content
    choice = result.get("choice") if isinstance(result, dict) else result
    if isinstance(choice, str) and choice.strip().upper() in {"A", "B"}:
        return choice.strip().upper()
    raise RuntimeError("The model did not return a valid A/B choice. No results from this run were saved.")


def call_choice(survey, persona, task_number, option_a, option_b, model):
    provider = model["provider"]
    timeout = 120
    if provider == "ollama":
        try:
            timeout = int(os.getenv("OLLAMA_TIMEOUT_SECONDS", "120"))
        except ValueError as exc:
            raise ValueError("OLLAMA_TIMEOUT_SECONDS must be an integer between 1 and 1800.") from exc
        if not 1 <= timeout <= 1800:
            raise ValueError("OLLAMA_TIMEOUT_SECONDS must be between 1 and 1800.")
    _, default_base, key_env = PROVIDERS[provider]
    base = os.getenv(f"{provider.upper()}_API_BASE", default_base).rstrip("/")
    api_key = os.getenv(key_env, "").strip()
    if provider != "ollama" and not api_key:
        raise RuntimeError(f"Set {key_env} on the backend before running this model.")
    system = (
        'You are a survey respondent simulator. Given a persona and two product options, '
        'choose exactly one option. Return only JSON: {"choice":"A"} or {"choice":"B"}.'
    )
    prompt = json.dumps({
        "survey": survey.title, "task_number": task_number,
        "persona_name": persona.name, "persona_attributes": persona.attributes,
        "option_a": option_a, "option_b": option_b,
    }, ensure_ascii=True)
    headers = {"Content-Type": "application/json"}
    if provider == "anthropic":
        endpoint = f"{base}/messages"
        headers.update({"x-api-key": api_key, "anthropic-version": "2023-06-01"})
        payload = {"model": model["model"], "max_tokens": 1024, "system": system,
                   "messages": [{"role": "user", "content": prompt}]}
    else:
        endpoint = f"{base}/chat/completions"
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        # Avoid forcing temperature/JSON mode, which are not supported by every model.
        payload = {"model": model["model"], "messages": [
            {"role": "system", "content": system}, {"role": "user", "content": prompt},
        ]}
        if provider == "openai" and model["model"] == "gpt-6-luna":
            payload["reasoning_effort"] = "none"
        if provider == "ollama":
            effort = os.getenv("OLLAMA_REASONING_EFFORT", "").strip()
            if effort:
                payload["reasoning_effort"] = effort
    req = request.Request(endpoint, data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST")
    try:
        with request.urlopen(req, timeout=timeout) as response:
            result = json.loads(response.read().decode("utf-8"))
    except error.HTTPError as exc:
        # Provider bodies may include request data; do not expose them to the browser.
        raise RuntimeError(f"{model['label']} request failed (HTTP {exc.code}). Check model access, credentials and provider limits.") from exc
    except TimeoutError as exc:
        raise RuntimeError(f"{model['label']} timed out after {timeout} seconds. The model may still be loading or generating. For local models, try OLLAMA_REASONING_EFFORT=none or increase OLLAMA_TIMEOUT_SECONDS.") from exc
    except (error.URLError, OSError) as exc:
        raise RuntimeError(f"Could not reach {model['label']}. Check the provider connection; for Ollama, ensure the server and model are running.") from exc
    except (ValueError, UnicodeError) as exc:
        raise RuntimeError("The provider returned an unreadable response.") from exc
    try:
        if provider == "anthropic":
            content = "".join(block["text"] for block in result["content"] if block.get("type") == "text")
        else:
            content = result["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError, AttributeError) as exc:
        raise RuntimeError("The provider returned no usable response.") from exc
    return parse_choice(content)
