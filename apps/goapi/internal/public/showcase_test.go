package public

import (
	"encoding/json"
	"testing"
)

func TestSceneMaterialSourceIDsDeduplicates(t *testing.T) {
	raw := json.RawMessage(`{"materials":{"a":{"sourceMaterialId":"11111111-1111-4111-8111-111111111111"},"b":{"sourceMaterialId":"11111111-1111-4111-8111-111111111111"},"c":{},"d":{"sourceMaterialId":"22222222-2222-4222-8222-222222222222"}}}`)
	ids := sceneMaterialSourceIDs(raw)
	if len(ids) != 2 {
		t.Fatalf("source IDs = %v", ids)
	}
}

func TestFillSceneWithMaterialParams(t *testing.T) {
	sourceID := "11111111-1111-4111-8111-111111111111"
	raw := json.RawMessage(`{"schemaVersion":2,"materials":{"a":{"sourceMaterialId":"11111111-1111-4111-8111-111111111111","map":null,"normalMap":"existing-normal"},"b":{"sourceMaterialId":"11111111-1111-4111-8111-111111111111","map":"existing-map"},"c":{"map":null}}}`)
	filled, err := fillSceneWithMaterialParams(raw, map[string]map[string]any{
		sourceID: {"map": "source-map", "normalMap": "source-normal", "aoMap": "source-ao"},
	})
	if err != nil {
		t.Fatal(err)
	}
	scene := decodeObject(t, filled)
	materials := scene["materials"].(map[string]any)
	a := materials["a"].(map[string]any)
	if a["map"] != "source-map" || a["normalMap"] != "existing-normal" || a["aoMap"] != "source-ao" || a["roughnessMap"] != nil || a["alphaMap"] != nil {
		t.Fatalf("filled material a = %v", a)
	}
	b := materials["b"].(map[string]any)
	if b["map"] != "existing-map" || b["normalMap"] != "source-normal" {
		t.Fatalf("filled material b = %v", b)
	}
	c := materials["c"].(map[string]any)
	if len(c) != 1 || c["map"] != nil {
		t.Fatalf("material without source changed = %v", c)
	}
}

func TestFillSceneWithoutParamsReturnsOriginal(t *testing.T) {
	raw := json.RawMessage(`{"materials":{}}`)
	filled, err := fillSceneWithMaterialParams(raw, nil)
	if err != nil || string(filled) != string(raw) {
		t.Fatalf("filled = %s, err=%v", filled, err)
	}
}
