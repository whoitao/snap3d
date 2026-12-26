package scene

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"strconv"
)

func decode(raw json.RawMessage) (any, bool) {
	if len(bytes.TrimSpace(raw)) == 0 {
		return nil, false
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return nil, false
	}
	var extra any
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		return nil, false
	}
	return value, true
}

func decodeObject(raw json.RawMessage) (map[string]any, bool) {
	value, ok := decode(raw)
	if !ok {
		return nil, false
	}
	object, ok := value.(map[string]any)
	return object, ok
}

func encode(value any) json.RawMessage {
	var buffer bytes.Buffer
	encoder := json.NewEncoder(&buffer)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		return nil
	}
	return bytes.TrimSuffix(buffer.Bytes(), []byte("\n"))
}

func object(value any) (map[string]any, bool) {
	result, ok := value.(map[string]any)
	return result, ok && result != nil
}

func array(value any) ([]any, bool) {
	result, ok := value.([]any)
	return result, ok
}

func number(value any) (float64, bool) {
	switch value := value.(type) {
	case json.Number:
		parsed, err := value.Float64()
		return parsed, err == nil
	case float64:
		return value, true
	case float32:
		return float64(value), true
	case int:
		return float64(value), true
	case int64:
		return float64(value), true
	default:
		return 0, false
	}
}

func integer(value any) (int, bool) {
	parsed, ok := number(value)
	if !ok || parsed != float64(int(parsed)) {
		return 0, false
	}
	return int(parsed), true
}

func boolean(value any) (bool, bool) {
	result, ok := value.(bool)
	return result, ok
}

func text(value any) (string, bool) {
	result, ok := value.(string)
	return result, ok
}

func cloneObject(value map[string]any) map[string]any {
	encoded := encode(value)
	cloned, _ := decodeObject(encoded)
	return cloned
}

func nonEmptySlice(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func itoa(value int) string { return strconv.Itoa(value) }
