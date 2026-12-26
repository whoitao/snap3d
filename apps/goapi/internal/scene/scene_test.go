package scene

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

var testNow = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func testProjectType(code string) ProjectType {
	return ProjectType{
		ID: "00000000-0000-4000-8000-000000000001", Code: code,
		Unit: "cm", DisplayUnit: "cm", GridSize: 0.1,
		Config:       json.RawMessage(`{"defaultCamera":{"position":[1.5,1.35,1.9],"target":[0,0.62,0],"fov":38},"sceneLimits":{"maxNodes":500,"maxTriangles":300000,"maxShadowLights":8}}`),
		DefaultScene: json.RawMessage(`{}`),
	}
}

func testObject(t *testing.T, raw json.RawMessage) map[string]any {
	t.Helper()
	value, ok := decodeObject(raw)
	if !ok {
		t.Fatalf("不是 JSON 对象: %s", raw)
	}
	return value
}

func testMesh(id string, sphere bool) map[string]any {
	geometry := map[string]any{"kind": "primitive", "shape": "box", "params": map[string]any{"width": 1, "height": 1, "depth": 1}}
	if sphere {
		geometry = map[string]any{"kind": "primitive", "shape": "sphere", "params": map[string]any{"radius": 0.5, "widthSegments": 32, "heightSegments": 16}}
	}
	return map[string]any{
		"id": id, "type": "mesh", "name": "网格 " + id, "parentId": nil,
		"transform": identityTransform([3]float64{0, 0.5, 0}), "geometry": geometry,
		"materialId": defaultMaterialID, "visible": true, "locked": false,
		"castShadow": true, "receiveShadow": true,
	}
}

func testSceneWithMeshes(t *testing.T, count int) json.RawMessage {
	t.Helper()
	scene := testObject(t, CreateInitial(testProjectType("generic"), testNow))
	nodes, _ := array(scene["nodes"])
	for index := 0; index < count; index++ {
		nodes = append(nodes, testMesh("n_sphere"+twoDigits(index+1)+"x", true))
	}
	scene["nodes"] = nodes
	return encode(scene)
}

func TestReadSchemaVersionAndGate(t *testing.T) {
	if version, ok := ReadSchemaVersion(json.RawMessage(`{"schemaVersion":2}`)); !ok || version != 2 {
		t.Fatalf("version = %d, %v", version, ok)
	}
	for _, raw := range []string{`{"schemaVersion":"3"}`, `{"schemaVersion":2.5}`, `{}`, `null`, `[]`} {
		if _, ok := ReadSchemaVersion(json.RawMessage(raw)); ok {
			t.Fatalf("非法版本被接受: %s", raw)
		}
	}
	gate := DetectVersionGate(json.RawMessage(`{"schemaVersion":3}`), 2)
	if gate == nil || gate.CurrentVersion != 3 || gate.SupportedVersion != 2 {
		t.Fatalf("gate = %+v", gate)
	}
	if failure := gate.Failure(); failure.Status != 409 || failure.Code != CodeInvalidState || failure.Fields["scene"] != "当前最多支持 v2" {
		t.Fatalf("gate failure = %+v", failure)
	}
	if gate := DetectVersionGate(json.RawMessage(`{"schemaVersion":3}`), 3); gate != nil {
		t.Fatalf("v3 不应命中 v3 gate: %+v", gate)
	}
	for _, raw := range []string{`{"schemaVersion":1}`, `{"nodes":[]}`, `"not-a-scene"`} {
		if gate := DetectVersionGate(json.RawMessage(raw), 2); gate != nil {
			t.Fatalf("旧数据不应命中 gate: %s", raw)
		}
	}
}

func TestRequiredCapabilitiesGolden(t *testing.T) {
	raw := json.RawMessage(`{
		"animation":{"tracks":[]},"collections":[{"id":"c1"}],
		"nodes":[
			{"type":"mesh","modifiers":[{"type":"boolean"}]},
			{"type":"mesh","materialSlots":["mat_a"],"groupSlots":[0]},
			{"type":"mesh","geometry":{"kind":"custom"}},
			{"type":"mesh","modifiers":[]},
			{"type":"light","light":{"kind":"rectArea"}},
			{"type":"group","linkedSourceId":"n_source000001"}
		],
		"materials":{"mat_a":{"projection":"triplanar","transmission":0.9},"mat_b":{"clearcoat":0}}
	}`)
	want := []string{"modifiers", "uvProjection", "materialSlots", "meshEdit", "physicalMaterial", "lighting", "animation", "collections", "linkedInstances"}
	got := RequiredCapabilities(raw)
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("capabilities = %v, want %v", got, want)
	}
	if got := RequiredCapabilities(json.RawMessage(`{"nodes":[{"modifiers":[]}],"materials":{}}`)); len(got) != 0 {
		t.Fatalf("空字段不应要求能力: %v", got)
	}
	declared := ReadClientCapabilities("animation, modifiers modifiers,unknown")
	if strings.Join(declared, ",") != "modifiers,animation" {
		t.Fatalf("declared = %v", declared)
	}
}

func TestRejectMissingCapabilities(t *testing.T) {
	raw := json.RawMessage(`{"nodes":[{"type":"mesh","modifiers":[{"type":"bevel"}],"geometry":{"kind":"custom"}}],"materials":{"mat_a":{"projection":"box"}}}`)
	failure := RejectMissingCapabilities(raw)
	if failure == nil || failure.Status != 409 || failure.Code != CodeUpgradeRequired {
		t.Fatalf("failure = %+v", failure)
	}
	if !strings.Contains(failure.Message, "modifiers, uvProjection, meshEdit") || !strings.Contains(failure.Fields["scene"], "缺少场景能力") {
		t.Fatalf("failure fields = %+v", failure)
	}
	if failure := RejectMissingCapabilities(raw, "modifiers,uvProjection,meshEdit"); failure != nil {
		t.Fatalf("完整声明仍被拒绝: %+v", failure)
	}
	if failure := RejectMissingCapabilities(json.RawMessage(`{"nodes":[]}`)); failure != nil {
		t.Fatalf("普通场景不应拒绝: %+v", failure)
	}
}

func TestCreateInitialAndMigrateV3(t *testing.T) {
	projectType := testProjectType("generic")
	initial := CreateInitial(projectType, testNow)
	if version, _ := ReadSchemaVersion(initial); version != 2 || NodeCount(initial) != 1 || HasVisibleMesh(initial) {
		t.Fatalf("initial version=%d nodes=%d visible=%v", version, NodeCount(initial), HasVisibleMesh(initial))
	}
	scene := testObject(t, initial)
	meta, _ := object(scene["meta"])
	if meta["createdAt"] != "2026-01-01T00:00:00.000Z" {
		t.Fatalf("createdAt = %v", meta["createdAt"])
	}
	validated := ValidateForType(initial, projectType, 3)
	if !validated.OK {
		t.Fatalf("默认场景 v3 校验失败: %+v", validated.Failure)
	}
	migrated := testObject(t, validated.Scene)
	if version, ok := ReadSchemaVersion(validated.Scene); !ok || version != 3 {
		t.Fatalf("schemaVersion = %d, %v", version, ok)
	}
	environment, _ := object(migrated["environment"])
	if intensity, _ := number(environment["environmentIntensity"]); intensity != 1 {
		t.Fatalf("environmentIntensity = %v", environment["environmentIntensity"])
	}
	rendering, _ := object(migrated["rendering"])
	if _, ok := object(rendering["postProcessing"]); !ok {
		t.Fatal("v3 缺少 postProcessing")
	}
	editor, _ := object(migrated["editor"])
	if bookmarks, ok := array(editor["bookmarks"]); !ok || len(bookmarks) != 0 {
		t.Fatalf("bookmarks = %v", editor["bookmarks"])
	}
	camera := migrated["nodes"].([]any)[0].(map[string]any)["camera"].(map[string]any)
	if fov, _ := number(camera["fov"]); fov != 38 {
		t.Fatalf("项目类型默认相机未应用: %v", camera)
	}
}

func TestEducationInitialGolden(t *testing.T) {
	projectType := testProjectType("education")
	initial := CreateInitial(projectType, testNow)
	if !HasVisibleMesh(initial) || NodeCount(initial) != 15 {
		t.Fatalf("education nodes=%d visible=%v", NodeCount(initial), HasVisibleMesh(initial))
	}
	scene := testObject(t, initial)
	foundEarth := false
	nodes, _ := array(scene["nodes"])
	for _, value := range nodes {
		node, _ := object(value)
		if node["name"] == "地球球体" {
			foundEarth = true
		}
	}
	if !foundEarth {
		t.Fatal("缺少地球球体")
	}
	animation, _ := object(scene["animation"])
	tracks, _ := array(animation["tracks"])
	track, _ := object(tracks[0])
	if track["nodeId"] != "n_earthglobe1" {
		t.Fatalf("animation = %v", scene["animation"])
	}
	materials, _ := object(scene["materials"])
	orbit, _ := object(materials["mat_eduorbit01"])
	switchMaterial, _ := object(materials["mat_eduswitch01"])
	if opacity, _ := number(orbit["opacity"]); opacity != 0.55 {
		t.Fatalf("教育模板 orbit opacity = %v", orbit["opacity"])
	}
	if roughness, _ := number(switchMaterial["roughness"]); roughness != 0.6 {
		t.Fatalf("教育模板 switch roughness = %v", switchMaterial["roughness"])
	}
	validated := ValidateForType(initial, projectType, 3)
	if !validated.OK {
		t.Fatalf("教育模板未通过 v3 校验: %+v", validated.Failure)
	}

	template := json.RawMessage(`{"schemaVersion":3,"projectType":"education","nodes":[{"type":"mesh","name":"后台模板标记","visible":true}]}`)
	projectType.DefaultScene = template
	selected := CreateInitial(projectType, testNow)
	if string(selected) != string(template) || NodeCount(selected) != 1 {
		t.Fatalf("后台模板未优先: %s", selected)
	}
}

func TestValidateStructureAndProjectType(t *testing.T) {
	projectType := testProjectType("generic")
	raw := testSceneWithMeshes(t, 1)
	scene := testObject(t, raw)
	nodes, _ := array(scene["nodes"])
	mesh, _ := object(nodes[1])
	mesh["materialId"] = "mat_missing0000"
	invalid := ValidateForType(encode(scene), projectType, 3)
	if invalid.OK || invalid.Failure.Status != 400 || invalid.Failure.Code != CodeValidationFailed {
		t.Fatalf("悬空材质结果 = %+v", invalid)
	}
	if _, ok := invalid.Failure.Fields["scene.nodes.1.materialId"]; !ok {
		t.Fatalf("缺少字段错误: %v", invalid.Failure.Fields)
	}

	mismatch := ValidateForType(raw, testProjectType("interior"), 3)
	if mismatch.OK || mismatch.Failure.Fields["scene.projectType"] == "" {
		t.Fatalf("项目类型不一致结果 = %+v", mismatch)
	}

	legacy := testObject(t, raw)
	delete(legacy, "schemaVersion")
	delete(legacy, "rendering")
	migrated := ValidateForType(encode(legacy), projectType, 3)
	if !migrated.OK {
		t.Fatalf("缺失版本旧数据迁移失败: %+v", migrated.Failure)
	}
	if version, _ := ReadSchemaVersion(migrated.Scene); version != 3 {
		t.Fatalf("迁移版本 = %d", version)
	}
}

func TestGuardTriangleBudgetGolden(t *testing.T) {
	projectType := testProjectType("generic")
	projectType.Config = json.RawMessage(`{"sceneLimits":{"maxNodes":500,"maxTriangles":1000,"maxShadowLights":8}}`)
	raw := testSceneWithMeshes(t, 2)
	guarded := GuardForProjectType(raw, projectType, "zh-CN", OperationPublish, 3)
	if guarded.OK || guarded.Failure.Status != 422 || guarded.Failure.Code != CodeSceneBudgetExceeded {
		t.Fatalf("guard = %+v", guarded)
	}
	failure := guarded.Failure
	if failure.Budget == nil || failure.Budget.Totals.Triangles != 1920 {
		t.Fatalf("budget = %+v", failure.Budget)
	}
	violation := failure.Budget.Violations[0]
	if violation.Metric != "triangles" || violation.Value != 1920 || violation.Limit == nil || *violation.Limit != 1000 || len(violation.NodeIDs) != 2 {
		t.Fatalf("violation = %+v", violation)
	}
	if violation.Suggestion == "" || !strings.Contains(failure.Fields["scene"], "无法发布") || !strings.Contains(failure.Fields["scene.budget.triangles"], "1000") {
		t.Fatalf("failure = %+v", failure)
	}
	if len(failure.Budget.Nodes) != 2 || failure.Budget.Nodes[0].Triangles != 960 {
		t.Fatalf("nodes = %+v", failure.Budget.Nodes)
	}

	restored := GuardForProjectType(raw, projectType, "en-US", OperationRestore, 3)
	if !strings.HasSuffix(restored.Failure.Message, ". Restore is blocked.") {
		t.Fatalf("restore message = %q", restored.Failure.Message)
	}
}

func TestUnknownGeometryPrecedesSchema(t *testing.T) {
	projectType := testProjectType("generic")
	scene := testObject(t, CreateInitial(projectType, testNow))
	unknown := testMesh("n_unknown00001", false)
	unknown["geometry"] = map[string]any{"kind": "primitive", "shape": "hypercube", "params": map[string]any{}}
	scene["nodes"] = []any{unknown}
	guarded := GuardForProjectType(encode(scene), projectType, "zh-CN", OperationPublish, 3)
	if guarded.OK || guarded.Failure.Status != 422 {
		t.Fatalf("guard = %+v", guarded)
	}
	found := false
	for _, violation := range guarded.Failure.Budget.Violations {
		if violation.Metric == "unknownGeometry" && violation.Limit == nil && violation.Advice == "replace_unknown_geometry" {
			found = true
		}
	}
	if !found || guarded.Failure.Budget.Totals.Triangles != 100000 {
		t.Fatalf("unknown budget = %+v", guarded.Failure.Budget)
	}
}

func TestBudgetBoundariesAndVisibleMesh(t *testing.T) {
	raw := testSceneWithMeshes(t, 2)
	measured := ComputeBudget(raw, BudgetLimits{})
	exact := ComputeBudget(raw, BudgetLimits{MaxTriangles: intPointer(measured.Totals.Triangles)})
	if !exact.OK {
		t.Fatalf("等于上限应通过: %+v", exact.Violations)
	}
	over := ComputeBudget(raw, BudgetLimits{MaxTriangles: intPointer(measured.Totals.Triangles - 1)})
	if over.OK || len(over.Violations) != 1 || len(over.Violations[0].NodeIDs) == 0 {
		t.Fatalf("超过上限未阻断: %+v", over)
	}

	byteScene := json.RawMessage(`{"nodes":[],"label":"中文"}`)
	byteCount := len(encode(testObject(t, byteScene)))
	if got := *ComputeBudget(byteScene, BudgetLimits{}).Totals.Bytes; got != byteCount {
		t.Fatalf("UTF-8 bytes = %d, want %d", got, byteCount)
	}
	if result := ComputeBudget(byteScene, BudgetLimits{MaxBytes: intPointer(byteCount)}); !result.OK {
		t.Fatalf("字节等于上限应通过: %+v", result.Violations)
	}
	if result := ComputeBudget(byteScene, BudgetLimits{MaxBytes: intPointer(byteCount - 1)}); result.OK || result.Violations[0].Metric != "bytes" {
		t.Fatalf("字节超限未阻断: %+v", result)
	}

	if !HasVisibleMesh(json.RawMessage(`{"nodes":[{"type":"mesh"}]}`)) {
		t.Fatal("mesh 缺省 visible 应视为可见")
	}
	if HasVisibleMesh(json.RawMessage(`{"nodes":[{"type":"mesh","visible":false},{"type":"camera"}]}`)) {
		t.Fatal("隐藏 mesh 不应满足发布条件")
	}
	if count := NodeCount(json.RawMessage(`{"nodes":[null,{"type":"group"}]}`)); count != 2 {
		t.Fatalf("NodeCount = %d", count)
	}
	if count := NodeCount(json.RawMessage(`{"nodes":"bad"}`)); count != 0 {
		t.Fatalf("非法 nodes 计数 = %d", count)
	}

	valid := GuardForProjectType(testSceneWithMeshes(t, 1), testProjectType("generic"), "zh-CN", OperationPublish, 3)
	if !valid.OK || valid.Budget == nil || valid.Budget.Totals.Triangles != 960 || !HasVisibleMesh(valid.Scene) {
		t.Fatalf("合法场景 Guard 失败: %+v", valid)
	}
}

func TestValidateV2TargetAndNewerVersion(t *testing.T) {
	projectType := testProjectType("generic")
	initial := CreateInitial(projectType, testNow)
	validated := ValidateForType(initial, projectType, 2)
	if !validated.OK {
		t.Fatalf("v2 默认场景校验失败: %+v", validated.Failure)
	}
	if version, _ := ReadSchemaVersion(validated.Scene); version != 2 {
		t.Fatalf("v2 输出版本 = %d", version)
	}
	future := testObject(t, initial)
	future["schemaVersion"] = 3
	rejected := ValidateForType(encode(future), projectType, 2)
	if rejected.OK || rejected.Failure.Fields["scene.schemaVersion"] == "" {
		t.Fatalf("旧目标接受 v3: %+v", rejected)
	}
}

func TestNodeAndShadowLightBudgetGolden(t *testing.T) {
	nodes := []any{map[string]any{"id": "n_group0000001", "type": "group"}}
	for index := 0; index < 12; index++ {
		nodes = append(nodes, map[string]any{
			"id": "n_light" + twoDigits(index+1) + "x", "type": "light", "visible": false,
			"light": map[string]any{"castShadow": true},
		})
	}
	result := ComputeBudget(encode(map[string]any{"nodes": nodes}), BudgetLimits{MaxNodes: intPointer(5), MaxShadowLights: intPointer(8)})
	if result.OK || len(result.Violations) != 2 || result.Violations[0].Metric != "nodes" || result.Violations[1].Metric != "shadowLights" {
		t.Fatalf("violations = %+v", result.Violations)
	}
	if result.Violations[0].Value != 13 || len(result.Violations[0].NodeIDs) != 8 {
		t.Fatalf("nodes violation = %+v", result.Violations[0])
	}
	if result.Violations[1].Value != 12 || len(result.Violations[1].NodeIDs) != 10 {
		t.Fatalf("shadow violation = %+v", result.Violations[1])
	}
}
