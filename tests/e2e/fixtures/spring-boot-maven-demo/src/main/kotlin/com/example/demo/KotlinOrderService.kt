package com.example.demo

import org.springframework.stereotype.Service

@Service
class KotlinOrderService(private val orderRepository: OrderRepository) {

  fun createOrder(customer: String, product: String): Order =
    orderRepository.save(Order(0, customer, product))
}
