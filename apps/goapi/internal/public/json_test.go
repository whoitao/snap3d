package public

import (
	"encoding/json"
	"testing"
	"time"
)

func decodeObject(t *testing.T, raw json.RawMessage) map[string]any {
	t.Helper()
	var value map[string]any
	if err := json.Unmarshal(raw, &value); err != nil {
		t.Fatalf("decode %s: %v", raw, err)
	}
	return value
}

func TestNormalizeProjectTypeConfigDefaults(t *testing.T) {
	config := decodeObject(t, normalizeProjectTypeConfig(json.RawMessage(`{"assetCategories":["wall"]}`)))
	if config["assetCategories"].([]any)[0] != "wall" || config["materialKeys"] == nil || config["environmentKeys"] == nil || config["sceneLimits"] == nil {
		t.Fatalf("config = %v", config)
	}
	camera := config["defaultCamera"].(map[string]any)
	if camera["fov"] != float64(35) || len(camera["position"].([]any)) != 3 {
		t.Fatalf("camera = %v", camera)
	}
}

func TestNormalizeMaterialEnvironmentAndLightDefaults(t *testing.T) {
	material := decodeObject(t, normalizeMaterialParams(json.RawMessage(`{"baseColor":"#ffffff"}`)))
	if material["baseColor"] != "#ffffff" || material["metalness"] != 0.1 || material["map"] != nil || material["side"] != "double" {
		t.Fatalf("material = %v", material)
	}
	environment := decodeObject(t, normalizeEnvironmentConfig(json.RawMessage(`{"exposure":1.2}`)))
	if environment["exposure"] != 1.2 || environment["toneMapping"] != "ACESFilmic" || len(environment["lights"].([]any)) != 2 {
		t.Fatalf("environment = %v", environment)
	}
	light := decodeObject(t, normalizeLightConfig(json.RawMessage(`{}`), "spot"))
	if light["castShadow"] != true || light["distance"] != float64(20) || light["angle"] == nil {
		t.Fatalf("light = %v", light)
	}
}

func TestNormalizeSceneGeometryAndManifestFallbacks(t *testing.T) {
	if actual := string(normalizeDefaultScene(json.RawMessage(`{"schemaVersion":2,"objects":{}}`))); actual != `{"schemaVersion":2,"objects":{}}` {
		t.Fatalf("valid scene changed: %s", actual)
	}
	if actual := string(normalizeDefaultScene(json.RawMessage(`{"schemaVersion":3}`))); actual != `{}` {
		t.Fatalf("unsupported scene = %s", actual)
	}
	if actual := string(normalizeDefaultScene(json.RawMessage(`{"schemaVersion":1.0}`))); actual != `{"schemaVersion":1.0}` {
		t.Fatalf("numeric scene version = %s", actual)
	}
	geometry := decodeObject(t, normalizeGeometry(json.RawMessage(`{}`)))
	if geometry["kind"] != "primitive" || geometry["shape"] != "box" {
		t.Fatalf("geometry = %v", geometry)
	}
	sphere := decodeObject(t, normalizeGeometry(json.RawMessage(`{"shape":"sphere","params":{}}`)))
	params := sphere["params"].(map[string]any)
	if sphere["kind"] != "primitive" || params["radius"] != 0.5 || params["widthSegments"] != float64(32) {
		t.Fatalf("sphere defaults = %v", sphere)
	}
	manifest := decodeObject(t, normalizeAssetModelManifest(json.RawMessage(`{}`)))
	if manifest["format"] != "glb" || manifest["triangleCount"] != float64(0) || len(manifest["nodes"].([]any)) != 0 {
		t.Fatalf("manifest = %v", manifest)
	}
}

func TestReadCatalogWhitelistDistinguishesMissingAndEmpty(t *testing.T) {
	if values := readCatalogWhitelist(json.RawMessage(`{}`), "materialKeys"); values != nil {
		t.Fatalf("missing whitelist = %#v", values)
	}
	if values := readCatalogWhitelist(json.RawMessage(`{"materialKeys":[]}`), "materialKeys"); values == nil || len(values) != 0 {
		t.Fatalf("empty whitelist = %#v", values)
	}
	values := readCatalogWhitelist(json.RawMessage(`{"assetCategories":[{"key":"wall"},"wall",null," floor "]}`), "assetCategories")
	if len(values) != 2 || values[0] != "wall" || values[1] != "floor" {
		t.Fatalf("asset categories = %#v", values)
	}
}

func TestCatalogSearchUsesNFKC(t *testing.T) {
	if actual := normalizeCatalogSearch("  ＦＵＬＬ　Ｒｏｏｍ  "); actual != "full room" {
		t.Fatalf("normalized search = %q", actual)
	}
}

func TestISOTimeUsesMilliseconds(t *testing.T) {
	value := time.Date(2025, 1, 1, 8, 0, 0, 123456789, time.FixedZone("UTC+8", 8*3600))
	if actual := isoTime(value); actual != "2025-01-01T00:00:00.123Z" {
		t.Fatalf("ISO time = %q", actual)
	}
}
