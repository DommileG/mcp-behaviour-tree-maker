using UnityEngine;

namespace Enemy.Spider
{
    [DisallowMultipleComponent]
    [AddComponentMenu("Enemy/Spider/Spider Attribute")]
    public sealed class SpiderAttribute : MonoBehaviour
    {
        [Header("Health")]
        [SerializeField] private float _maxHealth = 100f;
        [SerializeField] private float _currentHealth = 100f;
        [SerializeField] private GameObject _currentPlayer;

        [Header("Movement")]
        [SerializeField] private float _moveSpeed = 5f;
        [SerializeField] private float _moveRange = 1f;
        
        [Header("time")]
        [SerializeField] private float _waitTime = 1f;
        public float MoveSpeed => _moveSpeed;
        public float MoveRange => _moveRange;
        public float MaxHealth => _maxHealth;   
        public float CurrentHealth => _currentHealth;
        public bool IsDead => _currentHealth <= 0f;
        public GameObject CurrentPlayer => _currentPlayer;
        public float WaitTime => _waitTime;
        private void Awake()
        {
            _maxHealth = Mathf.Max(0f, _maxHealth);
            _currentHealth = Mathf.Clamp(_currentHealth, 0f, _maxHealth);
        }

        public void ResetHealth()
        {
            _currentHealth = _maxHealth;
        }

        public void TakeDamage(float damage)
        {
            if (damage <= 0f)
                return;

            _currentHealth = Mathf.Max(0f, _currentHealth - damage);
        }
    }
}
