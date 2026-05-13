using UnityEngine;

namespace Enemy.Spider
{
    [RequireComponent(typeof(SpiderAttribute))]
    public partial class SpiderStateMachine
    {
        [Header("Spider References")]
        [SerializeField] private SpiderAttribute _attribute;

        public SpiderAttribute Attribute => _attribute;

        partial void OnStateMachineAwake()
        {
            if (_attribute == null)
                TryGetComponent(out _attribute);
        }
    }
}
