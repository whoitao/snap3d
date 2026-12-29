package scene

import (
	"strings"
	"testing"
)

func testGroup(id, parent string, position [3]float64, linkedSourceID string) map[string]any {
	node := map[string]any{
		"id":        id,
		"type":      "group",
		"name":      id,
		"parentId":  nil,
		"transform": identityTransform(position),
		"visible":   true,
		"locked":    false,
	}
	if parent != "" {
		node["parentId"] = parent
	}
	if linkedSourceID != "" {
		node["linkedSourceId"] = linkedSourceID
	}
	return node
}

func linkedTestScene(t *testing.T, extra ...any) map[string]any {
	t.Helper()
	raw := CreateInitial(testProjectType("generic"), testNow)
	scene := testObject(t, raw)
	nodes, _ := array(scene["nodes"])
	scene["nodes"] = append(nodes, extra...)
	return scene
}

func validateLinkedScene(t *testing.T, scene map[string]any) ValidationResult {
	t.Helper()
	return ValidateForType(encode(scene), testProjectType("generic"), SchemaVersionV3)
}

func failureContains(result ValidationResult, want string) bool {
	if result.Failure == nil {
		return false
	}
	for _, message := range result.Failure.Fields {
		if strings.Contains(message, want) {
			return true
		}
	}
	return strings.Contains(result.Failure.Message, want)
}

func TestLinkedNestedAndChainAllowed(t *testing.T) {
	wallInG := testMesh("n_wall0000001", false)
	wallInG["parentId"] = "n_group000001"
	meshInO := testMesh("n_omesh00001", false)
	meshInO["parentId"] = "n_other000001"

	scene := linkedTestScene(t,
		testGroup("n_group000001", "", [3]float64{0, 0, 0}, ""),
		wallInG,
		testGroup("n_other000001", "", [3]float64{4, 0, 0}, ""),
		meshInO,
		// G 的规范子树内包含一个指向 O 的链接实例（嵌套链接）。
		testGroup("n_nested00001", "n_group000001", [3]float64{1, 0, 0}, "n_other000001"),
		// 外层实例引用 G，展开时会继续展开内层链接。
		testGroup("n_link0000001", "", [3]float64{2, 0, 0}, "n_group000001"),
		// 链式引用：I2 -> I1 -> G。
		testGroup("n_link0000002", "", [3]float64{3, 0, 0}, "n_link0000001"),
	)

	result := validateLinkedScene(t, scene)
	if !result.OK {
		t.Fatalf("嵌套/链式链接应通过校验: %+v", result.Failure)
	}

	// 预算展开必须递归复制：规范 2 个 mesh + I1(1) + I2 穿透 G(1) + N 展开 O(1)
	// + I3 展开 G 时复制 wall 与内层 N 的 O 内容(2) = 7。
	expanded := expandLinkedNodes(scene["nodes"].([]any))
	meshCount := 0
	for _, value := range expanded {
		if node, ok := object(value); ok && node["type"] == "mesh" {
			meshCount++
		}
	}
	if meshCount != 7 {
		t.Fatalf("递归展开后 mesh 数 = %d, want 7", meshCount)
	}
}

func TestLinkedPointerCycleRejected(t *testing.T) {
	scene := linkedTestScene(t,
		testGroup("n_link0000001", "", [3]float64{0, 0, 0}, "n_link0000002"),
		testGroup("n_link0000002", "", [3]float64{1, 0, 0}, "n_link0000001"),
	)
	result := validateLinkedScene(t, scene)
	if result.OK {
		t.Fatal("链接指针环应被拒绝")
	}
	if !failureContains(result, "引用链") {
		t.Fatalf("应报告引用链循环，得到: %+v", result.Failure)
	}
}

func TestLinkedContainmentCycleRejected(t *testing.T) {
	// I1 规范位于 G3 内并引用 G1；I2 位于 G1 内引用 G2；I3 位于 G2 内引用 G3。
	scene := linkedTestScene(t,
		testGroup("n_group000001", "", [3]float64{0, 0, 0}, ""),
		testGroup("n_group000002", "", [3]float64{0, 0, 0}, ""),
		testGroup("n_group000003", "", [3]float64{0, 0, 0}, ""),
		testGroup("n_link0000001", "n_group000003", [3]float64{0, 0, 0}, "n_group000001"),
		testGroup("n_link0000002", "n_group000001", [3]float64{0, 0, 0}, "n_group000002"),
		testGroup("n_link0000003", "n_group000002", [3]float64{0, 0, 0}, "n_group000003"),
	)
	result := validateLinkedScene(t, scene)
	if result.OK {
		t.Fatal("嵌套展开环应被拒绝")
	}
	if !failureContains(result, "嵌套链接展开") {
		t.Fatalf("应报告嵌套展开循环，得到: %+v", result.Failure)
	}
}

func TestLinkedInstanceCannotHaveChildren(t *testing.T) {
	child := testMesh("n_wall0000001", false)
	child["parentId"] = "n_link0000001"
	scene := linkedTestScene(t,
		testGroup("n_source0001", "", [3]float64{0, 0, 0}, ""),
		testGroup("n_link0000001", "", [3]float64{2, 0, 0}, "n_source0001"),
		child,
	)
	result := validateLinkedScene(t, scene)
	if result.OK {
		t.Fatal("链接实例挂规范子节点应被拒绝")
	}
	if !failureContains(result, "链接实例不能有子节点") {
		t.Fatalf("应报告实例子节点错误，得到: %+v", result.Failure)
	}
}
