package scene

import "encoding/json"

// ReadSchemaVersion 只接受 JSON 对象里的整数 schemaVersion。
func ReadSchemaVersion(raw json.RawMessage) (int, bool) {
	scene, ok := decodeObject(raw)
	if !ok {
		return 0, false
	}
	version, exists := scene["schemaVersion"]
	if !exists {
		return 0, false
	}
	return integer(version)
}

// DetectVersionGate 在迁移或规范化之前检测过新的场景版本。
func DetectVersionGate(raw json.RawMessage, target int) *VersionGate {
	current, ok := ReadSchemaVersion(raw)
	if !ok || current <= target {
		return nil
	}
	return &VersionGate{CurrentVersion: current, SupportedVersion: target}
}

// Failure 返回保存路径使用的版本硬门槛错误。
func (gate *VersionGate) Failure() *Failure {
	if gate == nil {
		return nil
	}
	return &Failure{
		Status:  409,
		Code:    CodeInvalidState,
		Message: "场景版本 v" + itoa(gate.CurrentVersion) + " 高于当前支持的 v" + itoa(gate.SupportedVersion) + "，请刷新或升级客户端后重试",
		Fields:  map[string]string{"scene": "当前最多支持 v" + itoa(gate.SupportedVersion)},
	}
}
