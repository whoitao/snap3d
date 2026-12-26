package scene

import (
	"encoding/json"
	"strings"
)

var capabilityOrder = []string{
	"modifiers",
	"uvProjection",
	"materialSlots",
	"meshEdit",
	"physicalMaterial",
	"lighting",
	"animation",
	"collections",
	"linkedInstances",
}

var physicalMaterialKeys = []string{
	"clearcoat", "clearcoatRoughness", "transmission", "thickness", "ior",
	"sheen", "sheenRoughness", "sheenColor", "iridescence", "iridescenceIOR",
	"anisotropy", "anisotropyRotation",
}

// RequiredCapabilities 扫描原始 JSON，空数组和空值不触发能力要求。
func RequiredCapabilities(raw json.RawMessage) []string {
	scene, ok := decodeObject(raw)
	if !ok {
		return []string{}
	}
	required := map[string]bool{}
	if value, exists := scene["animation"]; exists {
		if _, ok := object(value); ok {
			required["animation"] = true
		}
	}
	if hasEntries(scene["collections"]) {
		required["collections"] = true
	}
	if nodes, ok := array(scene["nodes"]); ok {
		for _, value := range nodes {
			node, ok := object(value)
			if !ok {
				continue
			}
			if node["type"] == "group" {
				if _, ok := node["linkedSourceId"].(string); ok {
					required["linkedInstances"] = true
				}
			}
			if hasEntries(node["modifiers"]) {
				required["modifiers"] = true
			}
			if hasEntries(node["materialSlots"]) || hasEntries(node["groupSlots"]) || hasEntries(node["faceSlots"]) {
				required["materialSlots"] = true
			}
			if light, ok := object(node["light"]); ok && usesAdvancedLighting(light) {
				required["lighting"] = true
			}
			if geometry, ok := object(node["geometry"]); ok && geometry["kind"] == "custom" {
				required["meshEdit"] = true
			}
		}
	}
	if materials, ok := object(scene["materials"]); ok {
		for _, value := range materials {
			material, ok := object(value)
			if !ok {
				continue
			}
			if _, ok := material["projection"].(string); ok {
				required["uvProjection"] = true
			}
			if usesPhysicalMaterial(material) {
				required["physicalMaterial"] = true
			}
		}
	}
	return orderedCapabilities(required)
}

// ReadClientCapabilities 去重、忽略未知声明，并按契约固定顺序返回。
func ReadClientCapabilities(header string) []string {
	declared := map[string]bool{}
	for _, token := range strings.FieldsFunc(header, func(r rune) bool { return r == ',' || r == ' ' || r == '\t' || r == '\r' || r == '\n' }) {
		for _, capability := range capabilityOrder {
			if token == capability {
				declared[token] = true
				break
			}
		}
	}
	return orderedCapabilities(declared)
}

// RejectMissingCapabilities 返回 nil 表示声明已覆盖原始场景需要的能力。
func RejectMissingCapabilities(raw json.RawMessage, declaredHeader ...string) *Failure {
	required := RequiredCapabilities(raw)
	if len(required) == 0 {
		return nil
	}
	header := ""
	if len(declaredHeader) > 0 {
		header = declaredHeader[0]
	}
	declared := map[string]bool{}
	for _, capability := range ReadClientCapabilities(header) {
		declared[capability] = true
	}
	missing := make([]string, 0, len(required))
	for _, capability := range required {
		if !declared[capability] {
			missing = append(missing, capability)
		}
	}
	if len(missing) == 0 {
		return nil
	}
	joined := strings.Join(missing, ", ")
	return &Failure{
		Status:  409,
		Code:    CodeUpgradeRequired,
		Message: "当前客户端不支持场景能力：" + joined + "；请刷新或升级后重试",
		Fields:  map[string]string{"scene": "缺少场景能力：" + joined},
	}
}

func orderedCapabilities(set map[string]bool) []string {
	result := make([]string, 0, len(set))
	for _, capability := range capabilityOrder {
		if set[capability] {
			result = append(result, capability)
		}
	}
	return result
}

func hasEntries(value any) bool {
	entries, ok := array(value)
	return ok && len(entries) > 0
}

func usesPhysicalMaterial(material map[string]any) bool {
	for _, key := range physicalMaterialKeys {
		value, exists := material[key]
		if !exists || value == nil {
			continue
		}
		if parsed, ok := number(value); ok {
			if parsed != 0 {
				return true
			}
			continue
		}
		return true
	}
	return false
}

func usesAdvancedLighting(light map[string]any) bool {
	if light["kind"] == "rectArea" {
		return true
	}
	if _, ok := number(light["colorTemperature"]); ok {
		return true
	}
	if value, ok := light["ies"].(string); ok && value != "off" {
		return true
	}
	return hasEntries(light["linkNodeIds"]) || hasEntries(light["linkCollectionIds"])
}

// CapabilityNames 返回契约顺序的独立副本。
func CapabilityNames() []string {
	return append([]string(nil), capabilityOrder...)
}
